# How It Works

This is a debugging-oriented tour of the thermal PoC: what runs where, how a
temperature reading turns into a job-migration decision, and where to look
when something isn't behaving. For setup instructions see `README.md`.

The system is a 4-stage loop that repeats forever, ~once every 1-5 seconds,
independently for each node:

```
DEPLOY -> COLLECT -> FORECAST -> ORCHESTRATE -> (back to COLLECT)
```

## 1. The 4-stage loop, mapped to files

### Stage 1 — Deploy

The thing you copy to each machine and run. On Computer 1 it's just
`python server.py`. On Computer 2 (and optionally Computer 1 too, since a
node can run alongside the server) it's the published, self-contained
agent: the `publish/NodeAgent/` folder, containing `NodeAgent.exe`,
`config.json`, and the .NET runtime bundled in — nothing else needs to be
installed on that machine. `publish/` is gitignored, so that folder doesn't
exist until you build it: `cd agent; dotnet publish -c Release -r win-x64
--self-contained -p:PublishSingleFile=true -o ..\publish\NodeAgent` (see
README.md's Computer 1 setup) — that's what you then copy to Computer 2.

The dashboard is the other thing that gets built. It's a React app in
`web/`; `npm run build` compiles it to plain HTML/CSS/JS in
`server/static/dist/`, which is gitignored the same way `publish/` is, so it
doesn't exist until you run `scripts\build_web.ps1`. `server.py` mounts that
directory at `/static` and serves its `index.html` at `/`. If the build is
missing, `GET /` returns a plain-text message telling you to run it rather
than a stack trace — the agent endpoints keep working regardless.

Node.js is needed for that build and *only* for that build, on Computer 1
only. Once `dist/` exists the server is just serving static files, so
Computer 2 never needs Node — it loads the dashboard over the network like
any other web page.

### Stage 2 — Collect

`agent/SensorReader.cs` opens LibreHardwareMonitor (`_computer.Open()`,
which is why the agent needs Administrator — it loads a kernel driver to
read CPU package temperature) and reads CPU temp, GPU temp, CPU
utilization and package power every 2 seconds.

`agent/Program.cs`'s telemetry loop packages that reading as JSON —
`{"node": "...", "cpu_temp": ..., "gpu_temp": ..., "cpu_util": ...,
"power_w": ...}` — and `POST`s it to `http://<server>:8000/ingest`.

On the server side, `server/server.py`'s `/ingest` endpoint hands the row
to `server/store.py` (`TelemetryStore.insert`), which appends it to a
SQLite table (`telemetry.db`) indexed by `(node, ts)`. That's the entire
write path — one row per sample, no aggregation at ingest time.

### Stage 3 — Forecast

Every 5 seconds (`FORECAST_EVERY_S` in `server/server.py`), the background
`_forecast_loop` calls `run_forecast_cycle`, which for each known node:

1. Pulls the last 180 seconds of samples for that node
   (`TelemetryStore.recent`).
2. Turns them into a feature vector via `server/features.py`
   (`build_features`): latest temp, mean temp, the slope of temp over time
   in °C/min, latest and mean CPU utilization, latest power draw. This
   needs at least 5 samples spanning at least 30 seconds — with less
   history than that, `build_features` returns `None` and the node isn't
   forecast yet (this is why a node needs ~30s of uptime before it can be
   flagged).
3. Feeds the vector to `server/forecaster.py` (`Forecaster.predict_max_temp`),
   which predicts the **maximum CPU temperature over the next 3 minutes**.
   If `model.pkl` exists it uses the trained Random Forest; otherwise it
   falls back to a simple linear-trend extrapolation (current temp +
   recent slope, capped) so the loop still works before you've calibrated.

### Stage 4 — Orchestrate

Still inside `run_forecast_cycle`: if the prediction is `>=` the alert
threshold (default 75°C, adjustable 40-100°C from the dashboard, persisted
by `server/settings.py`) and the node isn't already flagged, it gets
flagged — logged as `[FORECAST] ... -> flagged` and handed to
`server/balancer.py` (`LoadBalancer.set_flag`). The reverse happens when
the prediction drops back below threshold (`-> cleared`).

`server/balancer.py` is a pull-based job queue. Every second, each agent's
job loop (`agent/Program.cs`) calls `GET /jobs/next?node=<name>`. The
balancer's rule is simple: a flagged node gets `204 No Content` — no job,
ever, while it's flagged. An unflagged node gets the next queued job (a
synthetic CPU-burn task, see `agent/JobRunner.cs`, that genuinely heats the
CPU for the demo) unless it's "warm but safe," in which case it's
throttled to every second poll so jobs lean toward the coolest node. The
agent that gets `204` simply sleeps and polls again in 1s — the CPU idles
and cools, the predicted max drops, and a few forecast cycles later the
node is cleared and starts receiving jobs again.

## 2. Data flow diagram

```
 Computer 2 (or local)                       Computer 1
 ┌────────────────────┐                        ┌───────────────────────────────────┐
 │  NodeAgent.exe     │                        │  server.py (FastAPI, port 8000)   │
 │                    │  POST /ingest          │                                   │
 │  SensorReader ─────┼──── every 2s ────────► │  /ingest ─► store.py (SQLite)     │
 │  (LibreHardwareMon)│  {node,cpu_temp,...}   │                  │                │
 │                    │                        │                  ▼                │
 │                    │                        │        features.py (build_features│
 │                    │                        │                  │                │
 │                    │                        │                  ▼                │
 │                    │                        │   forecaster.py (predict_max_temp)│
 │                    │                        │        model.pkl or linear fallbac│
 │                    │                        │                  │                │
 │                    │                        │                  ▼                │
 │                    │                        │   run_forecast_cycle: flag/clear  │
 │                    │                        │                  │                │
 │                    │                        │                  ▼                │
 │  JobRunner ◄───────┼──── every 1s ───────── ┤   balancer.py (next_job / 204)    │
 │  (burn CPU N secs) │  GET /jobs/next        │                                   │
 │                    │  200 job | 204 none    │   static/dist/ ◄── WS /ws + /api  │
 └────────────────────┘                        └───────────────────────────────────┘
```

Every arrow into Computer 1 is initiated *by* Computer 2 (outbound HTTP
from the agent). Nothing ever connects from the server to the agent.

The browser is a third, independent client, and it only ever reads:

| What the dashboard calls | When | For |
|---|---|---|
| `WS /ws` | pushed every 2s | current state: temps, forecasts, flags, queue, ESG |
| `GET /api/history?window_s=` | once on load, again after a reconnect | back-fills the chart with past samples per node (60-3600s, 422 outside) |
| `POST /api/settings` | when you change the threshold | persists it via `settings.py` |
| `GET /api/esg.csv` | when you click Download CSV | the ESG figures as a file |

The websocket carries only *current* state, which is why the chart needs
`/api/history` to have anything to draw on page load; after that the client
appends each 2s tick itself and trims to the window rather than re-polling.
Closing the browser changes nothing — forecasting and job dispatch run in the
server's background loops whether anyone is watching or not.

## 3. Why pull-based jobs

The agent never listens on a port and never accepts inbound connections —
it only ever makes outbound `POST /ingest` and `GET /jobs/next` calls. That
means:

- Only **Computer 1** (running the server) needs a firewall rule opened
  (`scripts/open_firewall.ps1`, TCP 8000 inbound).
- Computer 2 needs **no** inbound rule, no port forwarding, no static IP —
  it just needs to be able to reach Computer 1's IP on the same LAN/Wi-Fi.
- This also makes the agent trivially safe to run on a laptop that moves
  between networks: if it can't reach the server, `[TELEMETRY] send
  failed` gets logged and it just keeps retrying every 2s.

## 4. The ESG math

Formulas live in `server/esg.py`; the constants they use live in
`server/esg_config.json` — edit that file (no code changes needed) to
match your own hardware/tariffs, then restart the server.

The tracker (`EsgTracker`) accumulates wall-clock seconds each node spends
**flagged** (i.e. load diverted away from it because it was forecast to
overheat). That "hot time avoided," converted to hours, feeds three
formulas:

```
kwh_saved   = hot_hours * node_power_kw * cooling_overhead_factor
usd_saved   = kwh_saved * price_usd_per_kwh
vnd_saved   = kwh_saved * price_vnd_per_kwh
co2_kg      = kwh_saved * co2_kg_per_kwh
```

Defaults in `esg_config.json`:

| Constant | Default | Meaning |
|---|---|---|
| `node_power_kw` | 0.065 | Extra power a node draws while under load |
| `cooling_overhead_factor` | 0.5 | Multiplier for the cooling energy avoided alongside the compute energy |
| `price_usd_per_kwh` | 0.10 | Electricity price, USD |
| `price_vnd_per_kwh` | 2500 | Electricity price, VND |
| `co2_kg_per_kwh` | 0.72 | Grid carbon intensity |

The live numbers are in the dashboard's ESG panel and downloadable as CSV
from `GET /api/esg.csv`.

**The two don't use the same units, on purpose.** `esg.py` and the CSV always
report the base units above — hours, kWh, USD, kg. A few minutes of demo
produces values like `0.00042` kWh in those units, which reads as noise. So
the dashboard rescales each figure to two significant figures in whichever
unit lands in a readable range — `420 mWh`, `300 mg`, `1.5 min` — and shows
`<0.01 ¢` rather than a string of zeros when a cost is below the smallest
unit anyone transacts in. Same number, different presentation: if the panel
says `415 mWh` the CSV will say `0.000415`. The CSV is the one to quote.

## 5. Debugging table

| Symptom | Check |
|---|---|
| Dashboard says "the dashboard has not been built yet" | `server/static/dist/` is missing — run `scripts\build_web.ps1` on Computer 1. The server is otherwise fine; agents keep reporting through it |
| Dashboard says "No agents reporting" | Agent console / `agent.log`: `[TELEMETRY] send failed` -> wrong `serverUrl` in `config.json`, or firewall (rerun `scripts/open_firewall.ps1` as Administrator on Computer 1), or server not running |
| CPU temp shows `—` (or `n/a` in the agent's own console) | Agent not run as Administrator (UAC prompt must be accepted — see `app.manifest`'s `requireAdministrator`), or antivirus blocked the LibreHardwareMonitor kernel driver |
| Node card says `NO SIGNAL` | Agent stopped or network dropped; the dashboard marks a node stale once its last sample is more than 10s old (`STALE_AFTER_S` in `server.py`). The card also reports how long ago its last reading was |
| Node card says `WARMING UP` | Normal for the first ~30s of a node's life — `build_features` has too little history to forecast yet. It clears itself |
| Red "Disconnected" banner across the top | The browser lost the websocket, i.e. the server process stopped or the network dropped. It retries every 2s and recovers on its own; the values below it are frozen, not current, and are dimmed to say so |
| "Linear-trend fallback — model not trained" badge | No `model.pkl` next to `server.py` — run calibration (`python server.py --calibrate`) then `python train_model.py`, then restart `python server.py` |
| Node never gets flagged | Threshold too high for your hardware (try 60-65°C for laptops, adjustable live in the dashboard, 40-100°C range), or not enough history yet — `build_features` needs at least 5 samples spanning 30s before a node can be forecast at all |
| Jobs not migrating | Check `server/server.log` for `[FORECAST]` (predicted temp vs threshold, flag/clear decisions) and `[BALANCER]` lines (job dispatch, flag state changes) — together they're the full decision trail for why a job went where it went |

Other useful log prefixes: `[GENERATOR]` (demo job enqueue, every 4s),
`[CALIBRATE]` (calibration phase progress, only in `--calibrate` mode),
`[SETTINGS]` (threshold changes from the dashboard), `[JOB]` (agent-side:
job start/finish), `[AGENT]` (agent startup banner).

You can also sanity-check the agent's sensors in isolation, without
touching the server, by running (as Administrator):

```
NodeAgent.exe --test-sensors
```

This prints CPU temp/GPU temp/CPU util/power once and exits — if any of
those show `n/a`, the problem is sensor access, not networking.

## 6. Log files

- `server/server.log` — everything the server logs (also mirrored to its
  console). Rotates only when you delete it; it's a plain append-only text
  file.
- `agent.log`, written next to `NodeAgent.exe` (i.e. in `publish/NodeAgent/`
  once copied to a machine) — everything the agent logs (also mirrored to
  its console).

Every consequential decision — a node getting flagged or cleared, a job
being dispatched, a threshold change, a calibration phase starting — is
logged in plain language with the prefixes above, specifically so you can
reconstruct "why did X happen" after the fact without attaching a
debugger.
