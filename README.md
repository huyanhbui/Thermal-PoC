# Thermal PoC — 2-Node Predictive Load Balancer

A small proof-of-concept that watches two computers' CPU temperatures,
**forecasts** which one is about to overheat over the next 3 minutes, and
**reroutes** work away from it before it gets there — then reports the
energy, money and CO2 saved by doing so. One machine runs the Python
server (ingest, forecasting, job balancing, dashboard); each machine
(including optionally the server's own) runs a small self-contained
Windows agent that reports sensors and executes jobs.

![Dashboard showing Node-A flagged AT RISK with its forecast above the
threshold line, and Node-B nominal and still receiving
work.](docs/dashboard-at-risk.jpg)

The moment the whole thing exists for: Node-A is **at 64.2 °C, still under
the 68 °C limit** — but it is forecast to reach **76.1 °C within three
minutes**, so it has already stopped receiving jobs and they are going to
Node-B instead. The dashed line in the shaded band on the right is that
forecast; the band is the next three minutes, which have not happened yet.

> Captured on a simulated telemetry feed on one machine, before calibration —
> which is why the model badge reads "linear-trend fallback". After you run
> `train_model.py` it reads "Random Forest". Retake this after your first real
> two-machine run if you want your own numbers in it.

## Contents

- [Prerequisites](#prerequisites)
- [Setup on Computer 1](#setup-on-computer-1)
- [Setup on Computer 2](#setup-on-computer-2)
- [First run — calibration & training (~25 minutes, once)](#first-run--calibration--training-25-minutes-once)
- [The demo](#the-demo)
- [Running the tests](#running-the-tests)
- [Debugging](#debugging)

## Prerequisites

- **Computer 1** (runs the server): Windows 10/11, Python 3.11+, and
  Node.js 20 or newer — Node is used **once, to build the dashboard**
  (see "Building the dashboard" below), never to run it. Also .NET 8 SDK,
  but only if you want to rebuild the agent yourself — the published exe in
  `publish/NodeAgent/` is self-contained and doesn't need it.
- **Computer 2** (runs an agent only): Windows 10/11, nothing else — the
  published agent bundles its own .NET runtime. **Do not install Node.js or
  Python on Computer 2.** It runs `NodeAgent.exe` and nothing else; the
  dashboard is served to it over the network like any other web page.
- Both computers on the same Wi-Fi/LAN, able to reach each other.

## Setup on Computer 1

A fresh PowerShell window opens at your user folder (e.g. `C:\Users\you`),
not the project folder — every command below is written relative to the
repo root, so **`cd` into the cloned repo first**, in every new terminal
you open:

```powershell
cd C:\path\to\Thermal-PoC
```

(Replace with wherever you cloned it — e.g. `cd E:\code\thermal-project`.)
If a command below fails with "cannot find path" or "term not recognized
... verify path is correct", the most common cause is being in the wrong
directory — run `pwd` to check where you are, then `cd` back to the repo
root.

You'll run the server and the agent in **two separate terminal windows**
that both stay open at the same time — the server keeps serving the
dashboard while the agent keeps reporting sensors and running jobs. Keep
that in mind throughout: whenever a step below says "server terminal" or
"agent terminal", it means one of these two windows.

> **Pasting multi-flag PowerShell commands:** if a command below has
> several `-flag value` pairs and your terminal wraps/pastes it across
> multiple lines, PowerShell may run each line as a separate command and
> fail with `The term '...' is not recognized`. Either paste the whole
> command as one single line, or use the provided `.ps1` script instead
> of typing the raw command.

**Terminal 1 (server):**

```powershell
cd server
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

**Building the dashboard**

The dashboard is a React app that lives in `web/`. The server serves its
compiled output from `server/static/dist/`, which isn't checked into git —
so build it once, from the repo root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_web.ps1
```

That runs `npm ci` then `npm run build` inside `web/`, and takes about a
minute the first time (seconds after that). Rerun it only if you change
something under `web/`; you don't need it to start the demo again.

This is the only step that uses Node.js, and it only ever runs on
Computer 1. If you skip it, the server still starts and the agents still
work, but `http://localhost:8000` will tell you the dashboard hasn't been
built rather than loading.

Open the firewall (once, **as Administrator**) so Computer 2 can reach the
server — run this from the repo root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\open_firewall.ps1
```

(Skip this if you're only testing locally on one machine — `localhost`
doesn't need the firewall opened.)

Activate the venv and start the server:

```powershell
cd server
.\.venv\Scripts\Activate.ps1
python server.py
```

You should see `Uvicorn running on http://0.0.0.0:8000`. Leave this
terminal running. It listens on port 8000 and serves the dashboard at
`/`. Find this machine's LAN IP with:

```powershell
ipconfig
```

— look for "IPv4 Address" under your active adapter (Wi-Fi or Ethernet).
(Only needed if a second computer will connect — for a local-only test,
`http://localhost:8000` is enough.)

**Building the agent:**

`publish/` is not checked into git, so you need to build it once. From
the repo root, this publishes a self-contained, single-file agent exe to
`publish\NodeAgent\`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\publish_agent.ps1
```

This is the exact folder you'll copy to Computer 2 in the next section.

**Terminal 2 (agent)** — open a new terminal window (remember: it also
starts at `C:\Users\you`, so `cd` into the repo root again first). If you
also want a local agent on this same machine, run the published exe (it
will prompt for Administrator via UAC — accept it):

```powershell
cd C:\path\to\Thermal-PoC
.\publish\NodeAgent\NodeAgent.exe
```

`publish\NodeAgent\config.json` already points at `http://localhost:8000`
with `nodeName: "Node-A"`, so no editing is needed for a local agent.
Leave this terminal running too — closing it stops that node's
telemetry and job execution.

## Setup on Computer 2

1. Copy the entire `publish\NodeAgent` folder to Computer 2 (USB drive,
   network share, whatever's convenient).
2. Edit `config.json` in that folder:
   ```json
   { "nodeName": "Node-B", "serverUrl": "http://<computer1-ip>:8000" }
   ```
   replacing `<computer1-ip>` with the IPv4 address you found above.
3. Double-click `NodeAgent.exe`. Accept the UAC prompt (the agent needs
   Administrator to read hardware sensors).

You should now see both `Node-A` and `Node-B` appear on the dashboard at
`http://<computer1-ip>:8000`.

## First run — calibration & training (~25 minutes, once)

The forecaster works out of the box with a rough linear-trend fallback,
but for real predictions it needs a trained model. This is a one-time
step (unless you change hardware):

1. In the **server terminal**, stop the normal server (Ctrl+C).
2. With the **agent terminal already running** (so the server has a node
   to record — repeat for Node-B too if you have a second computer set
   up), start calibration mode from the server terminal:
   ```powershell
   python server.py --calibrate
   ```
   This cycles each node through idle -> light load -> heavy load ->
   cooldown phases (~11 minutes per node). If you only have Node-A
   running, it'll calibrate Node-A and skip/wait on Node-B — that's
   expected, just let it finish Node-A. Watch the console/`server.log`
   for `[CALIBRATE] finished.` to know it's done. Don't close either
   terminal while this runs.
3. Train the model:
   ```powershell
   python train_model.py
   ```
   This needs at least 100 recorded rows (calibration produces far more)
   and prints a validation MAE, typically **1-3°C** — the average error
   of the 3-minute max-temp prediction. It saves `model.pkl` next to
   `server.py`.
4. Restart the normal server:
   ```powershell
   python server.py
   ```
   The dashboard's model badge should now read **"model: Random Forest"**
   instead of "fallback (not trained yet)".

## The demo

Open `http://<computer1-ip>:8000` in a browser (from either computer) and
watch jobs flow between the two node cards.

To make the effect obvious quickly, lower the alert threshold in the
dashboard to roughly **5°C above one node's current idle temperature**
(valid range 40-100°C). That node will heat up under normal job load,
its predicted max will cross the threshold, its card turns red / "AT
RISK", and jobs visibly divert to the other node. Once it cools back down
and its forecast drops below threshold, the flag clears and jobs resume.

## Running the tests

```powershell
cd server
python -m pytest tests/ -v
```

All 36 tests should pass — they cover the store, feature builder, ESG
math, settings, forecaster, balancer, calibration and the FastAPI server
itself. They don't need the dashboard to have been built.

## Debugging

See [`HOW_IT_WORKS.md`](HOW_IT_WORKS.md) for the full data-flow diagram,
the ESG formulas, log file locations, and a symptom-to-cause debugging
table.
