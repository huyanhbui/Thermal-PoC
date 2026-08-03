# Front-End Redesign Brief — Thermal Auto-Balancer Dashboard

> **How to use this:** open a fresh Claude Code session at the repo root
> (`E:\code\thermal-project`) and paste this whole file as the first message.
> It is written to be executed in phases with review points, not in one shot.

---

## 0. First, orient yourself

Before writing any code, read these files. Do not skip this — the brief below
references them by name and assumes you have seen them:

- `server/static/dashboard.html` — the entire current front-end (155 lines)
- `server/server.py` — FastAPI app: routes, WebSocket, state payload builder
- `server/store.py` — SQLite telemetry store (`recent()`, `latest()`, `nodes()`)
- `server/esg.py` — the savings/ESG numbers and their units
- `server/tests/test_server.py` — what must keep passing
- `README.md` — the setup story a user follows; you will be changing it
- `HOW_IT_WORKS.md` — data-flow reference

Invoke the `frontend-design:frontend-design` skill before making aesthetic
decisions, and the `dataviz` skill before writing any chart code.

---

## 1. What this product actually does

Two Windows machines run a small C# agent that reports CPU/GPU temperature,
utilisation and power to a Python FastAPI server every second. The server
forecasts each node's **maximum CPU temperature over the next 3 minutes** using
a trained Random Forest, and when that forecast crosses a user-set threshold it
**stops sending new jobs to that node** and routes them to the cooler one. It
then accounts for the energy, money and CO₂ that avoiding the hot runtime saved.

**The one sentence the UI has to communicate:** *we saw the overheat coming
before it happened, and moved the work in time.*

## 2. Who is looking at it

**Judges / stakeholders at a live demo.** Someone watches this screen for three
to five minutes, on a projector or a large TV, while being talked through it.
They are not going to study it. Design implications:

- The forecast-crossing → AT RISK → work-diverts sequence is the payload of the
  entire demo. It must be impossible to miss from across a room, and it must be
  legible as a *sequence*, not as a value that silently changed.
- The ESG numbers must read as *credible*, not as *impressive*. Right now they
  are printed to four decimal places, which does the opposite (see §4).
- Projector-safe: assume washed-out blacks and crushed low contrast. No 1px
  hairlines at 8% opacity, no mid-grey text on dark grey, nothing that depends
  on subtle tonal separation to be readable.

## 3. Hard constraints — do not break these

1. **The agent's HTTP contract is frozen.** `POST /ingest` and
   `GET /jobs/next?node=` are consumed by the compiled C# agent in
   `publish/NodeAgent/`. Do not change their paths, shapes or status codes
   (including the `204 No Content` for "no work for you").
2. **`GET /` must keep serving the dashboard** on port 8000. The README tells
   users to open `http://<computer1-ip>:8000` and that must remain true.
3. **All existing tests must pass**: `cd server && python -m pytest tests/ -v`
   → currently 32 passed. Any new endpoint you add gets its own tests.
4. **No CDN / no runtime network fetches.** This runs on an isolated LAN and
   the demo may have no working internet. Fonts, icons and libraries must be
   npm dependencies bundled into the build. Self-host fonts via `@fontsource`.
   A dashboard that renders in fallback Times New Roman on demo day is a
   failed redesign.
5. **Do not invent data.** Every number on screen must come from the payload in
   §5. No mock data, no placeholder sparklines, no "example" nodes shipped in
   the built UI.

### 3.1 Blast radius — the backend is working, keep it that way

The Python server is already built, tested and demoed. This is a front-end
redesign that needs three small server edits, not a backend refactor.

| File | Permitted change |
|---|---|
| `server/server.py` | **Only** these three: repoint `GET /` (currently `server.py:191-194`), add the `/static` mount, add `GET /api/history`. Nothing else. |
| `server/tests/test_server.py` | Append new tests. Do not modify or delete existing ones. |
| `server/static/dashboard.html` | Replaced by the built app. Keep the old file in git history; don't try to port it. |
| `README.md`, `.gitignore` | Prerequisites, build step, ignore rules. |
| `web/`, `scripts/build_web.ps1` | New. |

**Do not touch, for any reason:** `balancer.py`, `forecaster.py`, `features.py`,
`esg.py`, `settings.py`, `store.py`, `calibrate.py`, `train_model.py`,
`esg_config.json`, `model.pkl`, `telemetry.db`, anything under `agent/` or
`publish/`. If the redesign seems to require changing one of these, **stop and
ask** — that means the brief is wrong, not the backend.

Do not "improve", reformat, retype-annotate or reorganise Python you are only
passing through. The diff on `server.py` should be readable in one screen.

### 3.2 Known trap: `StaticFiles` will break all 32 tests if mounted naively

`server/static/dist/` is a build artifact and is gitignored, so it does **not
exist** on a clean checkout or in CI. Starlette's `StaticFiles` validates its
directory at construction time and raises
`RuntimeError: Directory '…' does not exist`. Because `test_server.py` calls
`create_app()` in every test, a plain

```python
app.mount("/static", StaticFiles(directory=dist), name="static")   # WRONG
```

turns all 32 tests red on any machine that hasn't run `npm run build` — which
includes a fresh clone of this repo.

Mount it with `check_dir=False`, and have `GET /` check for `index.html` at
request time and return a readable "run the build first" message if it's
missing. Verify by running the test suite **with `server/static/dist/`
deleted**; it must still be all green.

## 4. What is wrong with the current dashboard — be specific, fix these

This is the diagnosis. Treat it as a checklist, not as prose.

**Encoding / information design**

1. `tempColor()` paints the **entire node card background** with a hue-rotated
   HSL derived from absolute temperature. Three separate failures: text
   contrast changes unpredictably as the node heats; the green→red ramp is
   hard-coded to 35–90 °C and so is **unrelated to the actual threshold** (a
   node at 70 °C looks alarming even when the threshold is 90); and a
   full-bleed background is the least precise encoding available — you cannot
   read a value off it. Temperature belongs in a bounded element (a track, a
   bar, a chart axis). Status colour should key off **proximity to threshold**,
   not absolute degrees.
2. The forecast — the entire point of the product — is the **fifth of six
   identical text lines**, styled exactly like "Jobs received".
3. Every metric is a full sentence in a `<div class="metric">`: `"CPU temp:
   61.2°C"`. No hierarchy, no alignment, no unit/label separation, numbers not
   comparable across cards at a glance.
4. **There is no time-series anywhere.** This is a forecasting product where
   you cannot see the trend, cannot see the threshold relative to the trend,
   and cannot see whether a past forecast turned out to be right.
5. ESG precision is theatre: `kWh` to 3 dp, USD to 4 dp (`$0.0612`), VND to
   0 dp. Inconsistent, and false precision undermines the credibility it is
   trying to build.

**Craft**

6. Emoji as iconography (🌡️ ⚙️ 🖥️ 💚 ⚠️) — renders differently on every OS,
   carries no semantic meaning, and is the single strongest "unfinished" tell.
7. `font-family:"Segoe UI",sans-serif` — the Windows system default, i.e. no
   typographic decision was made. Font sizes are 18/16/14/13/12/11px: an
   arbitrary set with no scale or rhythm.
8. Live-updating numbers are set in proportional figures, so they **jitter
   horizontally** on every 2-second tick. Needs tabular figures.
9. `grid-template-columns: 1fr 320px; max-width:1100px` and no
   `<meta name="viewport">`. Zero responsive behaviour; broken on a tablet or
   a projector at a different aspect ratio.
10. The job-dispatch dot animation measures `getBoundingClientRect()` and
    appends absolutely-positioned divs to the map with a 1.4s `setTimeout`
    cleanup. It breaks on resize and scroll, and conveys nothing beyond
    "a job happened".
11. `.badge.flagged` uses an infinite opacity pulse with no
    `prefers-reduced-motion` guard, and it is the *only* alert affordance.

**Behaviour**

12. `alert()` for threshold validation.
13. **No connection state.** `ws.onclose` silently retries every 2s; if the
    server dies the user stares at frozen numbers with no indication anything
    is wrong. On a live demo this is the worst possible failure mode.
14. **No empty state.** Before any agent connects, `#nodes` is simply blank.
15. `#alerts` joins alert strings with three spaces into one text node.
16. Inline `onclick="saveThreshold()"`, module-scope mutable globals, no
    modules, no build.

## 5. The data you have — exact shapes

**`WS /ws`** pushes this full payload every **2.0 s** (`server.py:196`):

```jsonc
{
  "threshold_c": 67.0,
  "model_loaded": true,             // false => "fallback (not trained yet)"
  "queue_len": 3,
  "esg": {
    "hot_hours_avoided": 0.0123,    // hours
    "kwh_saved": 0.0012,            // kWh
    "usd_saved": 0.00012,           // USD
    "vnd_saved": 3.07,              // VND
    "co2_kg": 0.00086               // kg
  },
  "nodes": [
    {
      "name": "Node-A",
      "cpu_temp": 61.2,             // all five of these are NULLABLE
      "gpu_temp": null,
      "cpu_util": 34.0,
      "power_w": 42.1,
      "predicted_max": 66.4,        // max °C forecast over next 3 min
      "flagged": false,             // predicted_max >= threshold_c
      "dispatched": 118,            // cumulative jobs received
      "stale": false                // no sample for > 10 s
    }
  ]
}
```

Nulls are normal, not errors: `gpu_temp` is null on machines without a
readable GPU sensor, and `predicted_max` is null until a node has enough
history. Render "—" or an explicit "warming up" state, never `NaN`, never
`null`, never a zero.

**Other endpoints:** `GET /api/state` (same payload, one-shot),
`POST /api/settings {"threshold_c": float}` (valid range 40–100, returns
**422** outside it), `GET /api/esg.csv` (file download).

**Relevant server constants** (`server.py:29-36`): forecast window 180 s,
forecast recomputed every 5 s, node goes `stale` after 10 s, node disappears
entirely after 900 s of silence.

## 6. Backend work you must do: `GET /api/history`

The WebSocket only carries *current* state, so the charts have nothing to draw
on page load. Add one endpoint:

```
GET /api/history?window_s=900
→ { "window_s": 900,
    "nodes": { "Node-A": [ {"ts":…, "cpu_temp":…, "gpu_temp":…,
                            "cpu_util":…, "power_w":…}, … ] } }
```

- Implement it with the existing `store.recent(node, window_s, now)` for each
  node in `active_nodes(state, now)` — both already exist, do not add new SQL.
- Validate `window_s` with a Pydantic/`Query` constraint, `60 ≤ window_s ≤ 3600`,
  default 900. Reject out-of-range with 422, consistent with `/api/settings`.
- Project only the fields listed above; do not leak raw rows.
- Add tests to `server/tests/test_server.py` covering: happy path, window
  clamping/422, a node with no samples, and exclusion of ghost nodes (mirror
  the existing `test_ghost_node_from_old_session_excluded_from_active_state`).

**Client strategy:** fetch `/api/history` **once on mount** to backfill the
chart, then append each 2 s WebSocket tick client-side and trim to the window.
Do not poll history repeatedly.

### Optional Phase 2 — forecast accuracy (strongest credibility win, decide before starting)

Forecasts are currently computed and thrown away. Persisting them lets the
dashboard show *"we predicted 84 °C three minutes ago; it actually hit 83.1 °C"* —
which is what turns a judge's "nice chart" into "the model works". It costs a
new `forecasts(node, ts, predicted_max)` table in `store.py`, a write in
`run_forecast_cycle`, and an extra series in the history response. **Ask me
before building this** — it is real scope, not a freebie.

## 7. Stack and how it gets served

React + Vite + TypeScript + **Tailwind v4** (use `@tailwindcss/vite` and the
CSS-first `@theme` token block — do **not** scaffold a v3-style
`tailwind.config.js`). Charts: **Recharts**.

I know this adds a build step to a two-machine LAN PoC; that is a deliberate
choice, so implement the serving story properly rather than working around it:

- New `web/` directory at the repo root, alongside `agent/`, `server/`,
  `scripts/`.
- `vite.config.ts`: `base: "/static/"`, `build.outDir:
  "../server/static/dist"`, `build.emptyOutDir: true`.
- FastAPI: mount `StaticFiles(directory=<server>/static/dist)` at `/static`,
  and change `GET /` to return `static/dist/index.html`.
- **If `dist/` is missing, `GET /` must return a clear, readable message
  telling the user to run the build** — not a 500 or a stack trace. Someone
  will hit this.
- Dev workflow: `npm run dev` on :5173 with `server.proxy` forwarding `/api`
  and `/ingest` to `http://localhost:8000`, and `/ws` with `ws: true`.
- Add `scripts/build_web.ps1` (matching the style of the existing
  `scripts/publish_agent.ps1`) that runs `npm ci && npm run build`.
- `.gitignore`: add `web/node_modules/` and `server/static/dist/`.
- **README**: add Node.js 20+ to Computer 1's prerequisites, add the build step
  to the setup flow. Computer 2 is unaffected — it only runs the agent. Say so
  explicitly so nobody installs Node on the wrong machine.

> If demo-day reliability worries you more than a clean repo, the fallback is
> to commit `server/static/dist/` so the demo machine needs no Node at all.
> Mention it, don't do it unless I say so.

## 8. Design direction

**Register:** instrument panel / mission control. Not a marketing page, not a
SaaS landing page, not a crypto dashboard.

- **One question per screen region.** The screen answers, in order: *is anything
  about to overheat?* → *what is the evidence?* → *what did we save?* Layout
  should follow that priority, top-left to bottom-right.
- **Typography:** make an actual decision. A pairing — one face for UI/labels,
  one for numerals — beats one default face. Whatever you pick, all live
  numerals get `font-variant-numeric: tabular-nums` so nothing shifts on tick.
  Define a real modular scale as `@theme` tokens; no more ad-hoc 13px.
- **Colour:** a restrained neutral base plus **one** temperature scale and
  **one** alert accent. Temperature colour is a function of
  `(value − threshold)`, not of absolute degrees. Dark base is appropriate here
  (ops screen, dark rooms) but must hold up on a washed-out projector.
- **Motion is a budget, and the AT RISK transition owns most of it.** A node
  crossing the threshold should be the only thing on screen competing for
  attention when it happens. Everything else updates quietly — no per-tick
  animation on numbers that change every 2 seconds. Honour
  `prefers-reduced-motion` throughout.
- The load-generator → node flow visualisation can stay **if** it earns its
  place by carrying information (which node work is going to, and that it
  stopped going to the flagged one). Reimplement it as a layout-driven element,
  not `getBoundingClientRect()` + detached divs. If it can't be made
  informative, cut it.

## 9. The chart (this is the centrepiece — read the `dataviz` skill first)

Per node, or one shared chart with both nodes as series:

- **Solid line:** actual CPU temperature over the last ~5 minutes.
- **Horizontal reference line:** the current threshold, clearly labelled, and
  it must move live when the threshold is edited.
- **Forecast:** `predicted_max` is a **single scalar** — the max over the next
  3 minutes — not a curve. Represent it honestly: a marker or a bounded band at
  `now + 3min`, visually distinguished from measured data (dashed/lighter
  treatment). Do not draw a fake smooth prediction curve; a judge who asks
  "what is that line?" must get a true answer.
- The moment `predicted_max` crosses the threshold line is the emotional peak
  of the demo. Make the chart show that crossing.
- Handle: null gaps in the data, a node with < 30 s of history, and both nodes
  on very different temperature ranges.

## 10. States you must build (the current UI has none of them)

| State | Trigger | Required behaviour |
|---|---|---|
| Empty | no agents connected yet | Explain what to do, don't show a blank column |
| Warming up | node present, `predicted_max: null` | Say the forecaster needs history; don't show "n/a" |
| Stale | `stale: true` | Node visibly dimmed/marked; last-seen indication |
| At risk | `flagged: true` | The loud state. Unmissable at 3 m from a screen |
| Disconnected | WebSocket closed | Explicit banner + "reconnecting…"; freeze or grey the stale values so nobody reads a dead number as live |
| Fallback model | `model_loaded: false` | Honest badge — the demo tells the truth about whether the RF is trained |
| Threshold rejected | 422 from `/api/settings` | Inline field error. **No `alert()`** |

## 11. Explicitly forbidden

- Emoji used as iconography anywhere.
- Full-card background colour as a data encoding.
- `alert()`, `confirm()`, `prompt()`.
- Purple/indigo hero gradients, glassmorphism blur cards, generic "AI startup"
  styling. This is a hardware telemetry instrument.
- Any `<link>` or `<script>` pointing at an external host.
- Fabricated metrics, demo data, or lorem text in the shipped build.
- Changing `/ingest` or `/jobs/next`.

## 12. Suggested phasing — stop for review after each

1. **Scaffold + serving.** `web/` set up, Vite→FastAPI wiring, dev proxy,
   `/` serving the built app, README + `.gitignore` + build script updated.
   Ship a deliberately plain but correct UI. Verify the 32 tests still pass.
2. **`GET /api/history` + tests.**
3. **Design system.** `@theme` tokens, type scale, temperature scale, states.
4. **Node cards + status/alert model.** All seven states from §10.
5. **The chart.**
6. **ESG panel + threshold control + CSV export.**
7. **Motion, `prefers-reduced-motion`, accessibility, responsive pass.**

## 13. Definition of done — verify, don't assert

Run each of these and paste the actual output; do not claim completion without it.

- [ ] `cd server && python -m pytest tests/ -v` → all previously-passing tests
      still pass, plus new `/api/history` tests.
- [ ] Same suite green again **with `server/static/dist/` deleted** (see §3.2).
- [ ] `git diff --stat` on `server/` shows changes to `server.py` and
      `tests/test_server.py` only — no other Python file touched (§3.1).
- [ ] `cd web && npm run build` → succeeds with no TypeScript errors.
- [ ] `cd server && python server.py`, open `http://localhost:8000` → renders,
      **zero console errors or warnings**.
- [ ] Exercised with 0 nodes, 1 node, 2 nodes, and a killed agent (stale).
- [ ] Server killed mid-session → disconnected banner appears within ~5 s;
      server restarted → UI recovers without a manual refresh.
- [ ] Threshold set to a value ~5 °C above idle → node flags, chart shows the
      crossing, jobs visibly stop going to it. This is the demo; walk it.
- [ ] Threshold set to 20 → inline error, no `alert()`.
- [ ] Keyboard-reachable controls with visible focus; body text contrast
      ≥ 4.5:1; usable at 1280×720 and 1920×1080.
- [ ] `grep -rn "http://cdn\|https://cdn\|fonts.googleapis" web/` → no matches.
- [ ] Screenshot of the AT RISK moment, so the README placeholder at
      `README.md:11` can finally be filled in.
