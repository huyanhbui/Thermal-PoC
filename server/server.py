"""Main server process: ingest API, pull-based job dispatch, forecast loop,
demo load generator, ESG accounting, dashboard + WebSocket. Run:
    python server.py               (normal demo mode)
    python server.py --calibrate   (calibration recording, see calibrate.py)"""
import asyncio
import contextlib
import io
import logging
import os
import time
from dataclasses import dataclass

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from balancer import LoadBalancer
from esg import EsgTracker, load_esg_config
from forecaster import Forecaster
from settings import Settings
from store import TelemetryStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(message)s",
    handlers=[logging.StreamHandler(), logging.FileHandler("server.log")])
log = logging.getLogger("server")

WINDOW_S = 180.0        # history window fed to forecaster
FORECAST_EVERY_S = 5.0
GENERATOR_EVERY_S = 4.0
STALE_AFTER_S = 10.0
ACTIVE_WINDOW_S = 900.0 # nodes with no sample in this long are dropped entirely
                        # (forecasting, throttle temps, dashboard) rather than
                        # just marked stale -- avoids ghost nodes from an old
                        # telemetry.db session

DIST_DIR = os.path.join(os.path.dirname(__file__), "static", "dist")
BUILD_FIRST_MSG = """\
Thermal Auto-Balancer -- the dashboard has not been built yet.

The UI is compiled from web/ into server/static/dist/, which does not exist
on this machine. Build it once, from the repo root:

    powershell -ExecutionPolicy Bypass -File scripts\\build_web.ps1

or equivalently:

    cd web
    npm ci
    npm run build

Then reload this page. This needs Node.js 20+ on this machine only.

The server itself is running normally: the agents' /ingest and /jobs/next
endpoints and the /api/state JSON are unaffected by this.
"""

@dataclass
class AppState:
    store: TelemetryStore
    forecaster: Forecaster
    balancer: LoadBalancer
    esg: EsgTracker
    settings: Settings
    calibrate: bool = False

def make_state(db_path="telemetry.db", model_path="model.pkl",
               settings_path="settings.json", esg_path="esg_config.json",
               calibrate=False):
    return AppState(store=TelemetryStore(db_path),
                    forecaster=Forecaster(model_path),
                    balancer=LoadBalancer(),
                    esg=EsgTracker(load_esg_config(esg_path)),
                    settings=Settings(settings_path),
                    calibrate=calibrate)

def active_nodes(state, now):
    """Nodes with a sample within ACTIVE_WINDOW_S. Long-dead nodes (e.g. left
    over in telemetry.db from a previous session) drop out of forecasting,
    throttle comparisons and the dashboard entirely, rather than lingering
    as permanent OFFLINE? ghosts. Recently-quiet nodes (< ACTIVE_WINDOW_S)
    still count as active -- they just show up stale (see STALE_AFTER_S)."""
    result = []
    for node in state.store.nodes():
        latest = state.store.latest(node)
        if latest is not None and (now - latest.get("ts", 0)) <= ACTIVE_WINDOW_S:
            result.append(node)
    return result

def run_forecast_cycle(state, now):
    """Stage 3+4 core: predict per node, flag/clear, feed ESG tracker."""
    threshold = state.settings.get()["threshold_c"]
    preds = {}
    for node in active_nodes(state, now):
        samples = state.store.recent(node, WINDOW_S, now)
        pred = state.forecaster.predict_max_temp(samples)
        preds[node] = pred
        if pred is None:
            # No prediction usually means too little recent history -- but if
            # the node has gone quiet (agent died) rather than just started,
            # a stuck flag would otherwise block it forever and ESG would
            # accrue "hot time avoided" without bound. Clear it once its
            # latest sample goes stale.
            latest = state.store.latest(node) or {}
            if (now - latest.get("ts", 0)) > STALE_AFTER_S and state.balancer.is_flagged(node):
                log.info("[FORECAST] %s: no fresh data (stale) -> clearing "
                         "stuck flag", node)
                state.balancer.set_flag(node, False)
                state.esg.node_cleared(node, now)
            continue
        if pred >= threshold and not state.balancer.is_flagged(node):
            log.info("[FORECAST] %s: predicted max %.1f°C in next 3min >= "
                     "threshold %.1f -> flagged", node, pred, threshold)
            state.balancer.set_flag(node, True)
            state.esg.node_flagged(node, now)
        elif pred < threshold and state.balancer.is_flagged(node):
            log.info("[FORECAST] %s: predicted max %.1f°C < threshold %.1f "
                     "-> cleared", node, pred, threshold)
            state.balancer.set_flag(node, False)
            state.esg.node_cleared(node, now)
    return preds

def build_state_payload(state, now):
    stats = state.balancer.stats()
    nodes = []
    for node in sorted(active_nodes(state, now)):
        latest = state.store.latest(node) or {}
        samples = state.store.recent(node, WINDOW_S, now)
        nodes.append({
            "name": node,
            "cpu_temp": latest.get("cpu_temp"),
            "gpu_temp": latest.get("gpu_temp"),
            "cpu_util": latest.get("cpu_util"),
            "power_w": latest.get("power_w"),
            "predicted_max": state.forecaster.predict_max_temp(samples),
            "flagged": state.balancer.is_flagged(node),
            "dispatched": stats["dispatched"].get(node, 0),
            "stale": (now - latest.get("ts", 0)) > STALE_AFTER_S,
        })
    return {"threshold_c": state.settings.get()["threshold_c"],
            "model_loaded": state.forecaster.model_loaded,
            "queue_len": stats["queue_len"],
            "esg": state.esg.report(now),
            "nodes": nodes}

class IngestBody(BaseModel):
    node: str = Field(min_length=1)
    ts: float | None = None
    cpu_temp: float | None = None
    gpu_temp: float | None = None
    cpu_util: float | None = None
    power_w: float | None = None

class SettingsBody(BaseModel):
    threshold_c: float = Field(ge=40, le=100)

def create_app(state):
    @contextlib.asynccontextmanager
    async def lifespan(app):
        tasks = []
        if os.environ.get("POC_NO_BACKGROUND") != "1":
            if state.calibrate:
                from calibrate import calibration_task
                tasks = [asyncio.create_task(calibration_task(state))]
            else:
                tasks = [asyncio.create_task(_forecast_loop(state)),
                         asyncio.create_task(_generator_loop(state))]
        yield
        for t in tasks:
            t.cancel()

    app = FastAPI(lifespan=lifespan)

    @app.post("/ingest")
    def ingest(body: IngestBody):
        ts = body.ts if body.ts is not None else time.time()
        state.store.insert(body.node, ts, body.cpu_temp, body.gpu_temp,
                           body.cpu_util, body.power_w)
        return {"ok": True}

    @app.get("/jobs/next")
    def jobs_next(node: str):
        now = time.time()
        temps = {n: (state.store.latest(n) or {}).get("cpu_temp")
                 for n in active_nodes(state, now)}
        job = state.balancer.next_job(node, temps)
        if job is None:
            return Response(status_code=204)
        return job

    @app.get("/api/state")
    def api_state():
        return build_state_payload(state, time.time())

    @app.get("/api/history")
    def api_history(window_s: int = Query(900, ge=60, le=3600)):
        """Past samples per active node, so the dashboard's chart has something
        to draw on page load. The WebSocket only carries current state, so the
        client fetches this once on mount and appends live ticks after that."""
        now = time.time()
        nodes = {}
        for node in sorted(active_nodes(state, now)):
            nodes[node] = [{"ts": s["ts"], "cpu_temp": s["cpu_temp"],
                            "gpu_temp": s["gpu_temp"], "cpu_util": s["cpu_util"],
                            "power_w": s["power_w"]}
                           for s in state.store.recent(node, window_s, now)]
        return {"window_s": window_s, "nodes": nodes}

    @app.post("/api/settings")
    def api_settings(body: SettingsBody):
        state.settings.set_threshold(body.threshold_c)
        log.info("[SETTINGS] threshold set to %.1f°C", body.threshold_c)
        return {"ok": True}

    @app.get("/api/esg.csv")
    def esg_csv():
        r = state.esg.report(time.time())
        buf = io.StringIO()
        buf.write(",".join(r.keys()) + "\n")
        buf.write(",".join(f"{v:.6f}" for v in r.values()) + "\n")
        return Response(buf.getvalue(), media_type="text/csv",
                        headers={"Content-Disposition":
                                 "attachment; filename=esg_report.csv"})

    # check_dir=False: dist/ is a gitignored build artifact and is absent on a
    # clean checkout, where StaticFiles would otherwise raise at construction
    # time and take every test with it.
    app.mount("/static", StaticFiles(directory=DIST_DIR, check_dir=False),
              name="static")

    @app.get("/")
    def index():
        path = os.path.join(DIST_DIR, "index.html")
        if not os.path.exists(path):
            return PlainTextResponse(BUILD_FIRST_MSG, status_code=503)
        return FileResponse(path)

    @app.websocket("/ws")
    async def ws(sock: WebSocket):
        await sock.accept()
        try:
            while True:
                await sock.send_json(build_state_payload(state, time.time()))
                await asyncio.sleep(2.0)
        except WebSocketDisconnect:
            pass

    return app

async def _forecast_loop(state):
    while True:
        try:
            run_forecast_cycle(state, time.time())
        except Exception:
            log.exception("[FORECAST] cycle failed")
        await asyncio.sleep(FORECAST_EVERY_S)

async def _generator_loop(state):
    """Demo load generator: keeps a steady stream of burn jobs flowing."""
    while True:
        job = state.balancer.enqueue_job(duration_s=10, cores=0)
        if job:
            log.info("[GENERATOR] enqueued job %s", job["id"])
        await asyncio.sleep(GENERATOR_EVERY_S)

if __name__ == "__main__":
    import argparse
    import uvicorn
    parser = argparse.ArgumentParser()
    parser.add_argument("--calibrate", action="store_true",
                        help="record a calibration load-cycle run (see calibrate.py)")
    args = parser.parse_args()
    app_state = make_state(calibrate=args.calibrate)
    application = create_app(app_state)
    uvicorn.run(application, host="0.0.0.0", port=8000)
