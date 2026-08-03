import os
import time
os.environ["POC_NO_BACKGROUND"] = "1"
from fastapi.testclient import TestClient
from server import (ACTIVE_WINDOW_S, STALE_AFTER_S, active_nodes, build_state_payload,
                    create_app, make_state, run_forecast_cycle)

def make_test_state(tmp_path):
    return make_state(db_path=":memory:",
                      model_path=str(tmp_path / "no_model.pkl"),
                      settings_path=str(tmp_path / "settings.json"),
                      esg_path=str(tmp_path / "esg.json"))

def post_ramp(client, node, start_ts, start_temp, slope_per_min, n=10, step=10.0):
    for i in range(n):
        ts = start_ts + i * step
        client.post("/ingest", json={
            "node": node, "ts": ts,
            "cpu_temp": start_temp + slope_per_min * (i * step) / 60.0,
            "gpu_temp": None, "cpu_util": 90.0, "power_w": 40.0})

def test_full_loop_flags_hot_node_and_blocks_jobs(tmp_path):
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    post_ramp(client, "Node-A", 0.0, 70.0, slope_per_min=6.0)   # heading past 75
    post_ramp(client, "Node-B", 0.0, 45.0, slope_per_min=0.0)
    now = 95.0
    preds = run_forecast_cycle(state, now=now)
    assert preds["Node-A"] > 75.0 and preds["Node-B"] < 75.0
    for _ in range(3):
        state.balancer.enqueue_job()
    r = client.get("/jobs/next", params={"node": "Node-A"})
    assert r.status_code == 204                                  # flagged: no work
    r = client.get("/jobs/next", params={"node": "Node-B"})
    assert r.status_code == 200 and "duration_s" in r.json()
    # In real operation the forecast loop and payload build are separated by
    # real wall-clock time (the 5s cycle), during which EsgTracker accrues
    # flagged-time. Calling both with the identical `now` used above would
    # make hot_hours_avoided mathematically zero (now - now == 0), so advance
    # slightly to reflect that time passes between a flag and the next poll.
    payload = build_state_payload(state, now=now + 1.0)
    node_a = next(n for n in payload["nodes"] if n["name"] == "Node-A")
    assert node_a["flagged"] is True and node_a["predicted_max"] > 75.0
    assert payload["esg"]["hot_hours_avoided"] > 0

def test_cooled_node_gets_cleared(tmp_path):
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    post_ramp(client, "Node-A", 0.0, 70.0, slope_per_min=6.0)
    run_forecast_cycle(state, now=95.0)
    assert state.balancer.is_flagged("Node-A")
    post_ramp(client, "Node-A", 100.0, 55.0, slope_per_min=-3.0)
    run_forecast_cycle(state, now=195.0)
    assert not state.balancer.is_flagged("Node-A")

def test_settings_roundtrip_and_validation(tmp_path):
    client = TestClient(create_app(make_test_state(tmp_path)))
    assert client.get("/api/state").json()["threshold_c"] == 75.0
    assert client.post("/api/settings", json={"threshold_c": 80}).status_code == 200
    assert client.get("/api/state").json()["threshold_c"] == 80.0
    assert client.post("/api/settings", json={"threshold_c": 20}).status_code == 422

def test_ingest_validates_node_and_csv_export(tmp_path):
    client = TestClient(create_app(make_test_state(tmp_path)))
    assert client.post("/ingest", json={"cpu_temp": 50}).status_code == 422
    r = client.get("/api/esg.csv")
    assert r.status_code == 200 and "kwh_saved" in r.text

def test_stale_flagged_node_gets_cleared_and_stops_accruing_esg(tmp_path):
    # Node-A ramps hot and gets flagged, then its agent "dies" (no more
    # samples). Once its data goes stale enough that the forecaster can no
    # longer produce a prediction, the stuck flag should clear instead of
    # persisting forever, and ESG must stop accruing hot_hours for it.
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    post_ramp(client, "Node-A", 0.0, 70.0, slope_per_min=6.0)
    run_forecast_cycle(state, now=95.0)
    assert state.balancer.is_flagged("Node-A")
    hot_hours_while_flagged = state.esg.report(now=95.0 + 1)["hot_hours_avoided"]
    assert hot_hours_while_flagged > 0

    # Jump far enough forward, with no new samples, that the 180s forecast
    # window is empty (pred is None) and the last sample is well past
    # STALE_AFTER_S -- this is what an agent that crashed looks like.
    stale_now = 95.0 + 200.0
    assert stale_now - 90.0 > STALE_AFTER_S
    preds = run_forecast_cycle(state, now=stale_now)
    assert preds["Node-A"] is None
    assert not state.balancer.is_flagged("Node-A")

    hot_hours_at_clear = state.esg.report(now=stale_now)["hot_hours_avoided"]
    hot_hours_much_later = state.esg.report(now=stale_now + 3600.0)["hot_hours_avoided"]
    assert hot_hours_much_later == hot_hours_at_clear   # stopped growing

def test_ghost_node_from_old_session_excluded_from_active_state(tmp_path):
    # Node-Old only has samples from hours ago (e.g. left over in
    # telemetry.db from a previous run). It must not contribute a cold
    # temperature to throttle comparisons or show up as a permanent
    # OFFLINE? card -- it should just be treated as if it never existed.
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    now = 100000.0
    old_ts = now - ACTIVE_WINDOW_S - 60.0   # comfortably past ACTIVE_WINDOW_S
    client.post("/ingest", json={"node": "Node-Old", "ts": old_ts,
                                  "cpu_temp": 30.0, "gpu_temp": None,
                                  "cpu_util": 5.0, "power_w": 10.0})
    post_ramp(client, "Node-Fresh", now - 90.0, 60.0, slope_per_min=0.0)

    active = active_nodes(state, now)
    assert "Node-Fresh" in active and "Node-Old" not in active

    payload = build_state_payload(state, now)
    names = [n["name"] for n in payload["nodes"]]
    assert "Node-Fresh" in names and "Node-Old" not in names

    preds = run_forecast_cycle(state, now)
    assert "Node-Old" not in preds and "Node-Fresh" in preds

# --- GET /api/history -------------------------------------------------------
# Unlike the tests above, these go through the live endpoint, which reads
# time.time() itself -- so their samples are posted relative to real wall clock
# rather than the synthetic 0.0-based timeline used elsewhere in this file.

def test_history_returns_projected_samples_for_active_nodes(tmp_path):
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    now = time.time()
    post_ramp(client, "Node-A", now - 95.0, 60.0, slope_per_min=0.0)

    r = client.get("/api/history")
    assert r.status_code == 200
    body = r.json()
    assert body["window_s"] == 900              # documented default
    assert list(body["nodes"]) == ["Node-A"]

    samples = body["nodes"]["Node-A"]
    assert len(samples) == 10
    # Projected, not raw rows: no `node` column leaks through.
    assert set(samples[0]) == {"ts", "cpu_temp", "gpu_temp", "cpu_util", "power_w"}
    assert samples[0]["ts"] < samples[-1]["ts"]  # ascending, chart-ready
    assert samples[-1]["cpu_temp"] == 60.0
    assert samples[-1]["gpu_temp"] is None       # nulls survive as nulls

def test_history_rejects_window_outside_range(tmp_path):
    client = TestClient(create_app(make_test_state(tmp_path)))
    assert client.get("/api/history", params={"window_s": 59}).status_code == 422
    assert client.get("/api/history", params={"window_s": 3601}).status_code == 422
    assert client.get("/api/history", params={"window_s": 60}).status_code == 200
    assert client.get("/api/history", params={"window_s": 3600}).status_code == 200

def test_history_window_excludes_older_samples(tmp_path):
    # Node-Quiet last reported ~5 minutes ago: still active (well inside
    # ACTIVE_WINDOW_S) so it keeps its entry, but a narrow window catches
    # none of its samples. The key must still be present, with an empty list --
    # "this node has nothing to plot" is not the same as "this node is gone".
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    now = time.time()
    post_ramp(client, "Node-Quiet", now - 400.0, 50.0, slope_per_min=0.0)

    wide = client.get("/api/history", params={"window_s": 900}).json()
    assert len(wide["nodes"]["Node-Quiet"]) == 10
    narrow = client.get("/api/history", params={"window_s": 60}).json()
    assert narrow["nodes"]["Node-Quiet"] == []

def test_history_excludes_ghost_node_from_old_session(tmp_path):
    # Mirrors test_ghost_node_from_old_session_excluded_from_active_state.
    # The window here (3600s) is deliberately wider than ACTIVE_WINDOW_S, so
    # the ghost's sample falls inside the requested time range -- it must be
    # excluded because the node is inactive, not because the window missed it.
    state = make_test_state(tmp_path)
    client = TestClient(create_app(state))
    now = time.time()
    client.post("/ingest", json={"node": "Node-Old",
                                 "ts": now - ACTIVE_WINDOW_S - 60.0,
                                 "cpu_temp": 30.0, "gpu_temp": None,
                                 "cpu_util": 5.0, "power_w": 10.0})
    post_ramp(client, "Node-Fresh", now - 90.0, 60.0, slope_per_min=0.0)

    nodes = client.get("/api/history", params={"window_s": 3600}).json()["nodes"]
    assert "Node-Fresh" in nodes and "Node-Old" not in nodes
