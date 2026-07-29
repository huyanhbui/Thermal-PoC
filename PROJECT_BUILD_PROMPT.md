# Build Prompt — Thermal-Aware Auto-Balancing Monitoring System (PoC)

> Generated from `BÁO CÁO TỔNG QUAN DỰ ÁN.md`. Every requirement below is traceable to that report.
> Sections marked **[ASSUMPTION]** are not specified in the report and need your decision before/while building.

---

## 1. Project Context

Build a **closed-loop, fully automated system** that monitors server hardware health, forecasts overheating with AI, and proactively reroutes workloads to prevent it — a PoC demonstrating a future "Zero-Hardware" SaaS product for data center thermal/cost/ESG management.

Target for this build: a **2-node PoC** (per report §4, "bản PoC 2 node hiện tại"). **[ASSUMPTION]** A 3rd node ("Node C") is referenced in the routing example in §2 — decide whether the PoC includes 2 or 3 nodes; report explicitly says the current PoC scope is 2 nodes, so default to **2 nodes (Node A + Node B)** unless told otherwise.

The system runs as a **fully automated closed loop with 4 stages**, described below. Implement each stage as a distinct, testable component.

---

## 2. Core Operating Loop (4 Stages)

### Stage 1 — Deployment
- An **Agent** integrates into the customer's server infrastructure.
- It operates at the **OS administration layer**, connecting via **standard OS APIs only**.
- Hard constraint: **must NOT touch/access the private data layer** of the host (no application data, no user files — hardware telemetry only).
- **[ASSUMPTION]** Target OS(es) for the agent (Windows/Linux/both), and which specific OS APIs/libraries to use (e.g., `psutil`, LibreHardwareMonitor, `nvidia-smi`, IPMI, WMI) — need to be chosen since the report doesn't name them.

### Stage 2 — Metric Collection
The agent must **continuously** extract exactly 3 metric groups:
1. **Core temperature** — current temperature of CPU/GPU cores.
2. **Resource usage ratio** — utilization percentage of resources.
3. **Power draw** — power consumption.

Requirements:
- Continuous/streaming collection (not one-off polling on demand).
- Must work per-node, tagged with node identity, for at least 2 nodes simultaneously.
- **[ASSUMPTION]** Sampling interval — report doesn't specify; propose one (e.g., 1–5s) and justify given the AI forecast horizon in Stage 3 (3 minutes).

### Stage 3 — AI Analysis & Forecasting
- Feed collected metrics into a **Random Forest model**.
- The system must compute and issue **early warnings**, e.g.:
  > "Node A will exceed the 85°C threshold within the next 3 minutes at the current load."
- This is a **forecasting task** (predict time-to-threshold-breach or future temperature trajectory), not just anomaly detection on current values.
- **[ASSUMPTION]** Training data source/labels, feature set (raw metrics vs. engineered rolling features), retrain cadence, and the exact prediction target (regression on time-to-threshold vs. classification of "will breach in N minutes") are not specified — propose a concrete design.

### Stage 4 — Proactive Orchestration
- The moment an overheating forecast is triggered, the **Load Balancer** intervenes automatically (no human in the loop).
- New task/workload streams are **blocked from being sent to the at-risk node** (e.g., Node A).
- Those streams are **rerouted to the safer node(s)** (Node B / Node C — whichever are currently at a safer temperature).
- The at-risk node is **freed of load so it can cool naturally** (no forced throttling/shutdown mentioned — just load removal).
- **[ASSUMPTION]** What "workload" concretely means in the PoC (HTTP requests, batch jobs, simulated synthetic load?) and the load-balancing mechanism (reverse proxy, custom scheduler, container orchestrator) — not specified in the report; propose something simulate-able for a 2-node PoC.

---

## 3. Required Outputs

The report splits deliverables into two subsystems. Build **both**, but treat 3.1 as the primary demo-facing deliverable for this PoC (it's explicitly called out in the report's conclusion as "the key commercial highlight" to prove SaaS viability to judges).

### 3.1 Commercial SaaS Output — Web Dashboard (Data Center Admin UI)

A web-based dashboard with exactly **3 display features**:

**A. Real-Time Temperature Map**
- Grid view of the server cluster as colored blocks (one block per node).
- Color scale by temperature: **Green = cool, Yellow = warm, Red = hot**.
- Must visually show workload **migrating from Red blocks to Green blocks** in real time — i.e., the UI should animate/illustrate the load-balancer's rerouting action, not just show static temperatures. This is meant to demonstrate the load-balancing algorithm's effectiveness visually.

**B. Savings & Environmental Impact Report**
- **Power savings**: total kWh of cooling energy saved per week/month.
- **Cost efficiency**: convert energy saved into financial value (USD/VND).
- **ESG report**: CO2 emissions reduced (statistics), with **periodic exportable report files** suitable for submission to green-certification bodies.
- **[ASSUMPTION]** The report doesn't specify the calculation methodology for kWh-saved, cost conversion rates, or CO2 conversion factors — propose a transparent, documented formula (e.g., PUE-based cooling estimate × avoided runtime at high thermal load) since this will be scrutinized as "commercial proof."

**C. Alert Configuration Module**
- Lets the user set safety thresholds (e.g., "auto-trigger orchestration when any node hits 75°C").
- Must be user-editable at runtime and actually wire into the Stage 3/4 trigger logic (not just a display).

### 3.2 Technical/Experimental Output (PoC-facing)
- **[ASSUMPTION]** Report §3 is titled to cover both "Bản Thương mại" (commercial) and "Bản Thử nghiệm" (experimental/test) outputs but only fully details 3.1 (commercial). For the experimental/technical side, the report only implies: the 2-node PoC must actually run the full Stage 1–4 loop end-to-end and be demoable. Confirm with report owner if there's a separate technical-output spec, otherwise treat "make the 4-stage loop actually work live on 2 nodes" as the experimental deliverable.

---

## 4. Non-Functional / Judging Constraints (inferred from report intent)

- **Automation**: the entire loop (collect → forecast → reroute) must run with **zero manual intervention** once deployed — this is the core value prop per report §2 ("mô hình vòng lặp kín hoàn toàn tự động").
- **Non-invasiveness**: agent must not access private/application data — only hardware telemetry via OS-standard APIs (§2, Stage 1). This should be demonstrably true (e.g., document exactly which APIs are called).
- **Demoability**: the temperature-map UI and the red→green migration visualization are explicitly meant to prove the algorithm works to a judging panel — prioritize this being visually convincing and live/real-time, not just accurate.
- **Business narrative**: the ESG/cost dashboard exists to prove SaaS commercial viability ("Zero-Hardware" model) — treat the numbers/report export as a real deliverable, not decoration.

---

## 5. Suggested Build Order (maps to report structure)

1. Stage 2 agent: cross-platform hardware telemetry collector (temp/usage/power) for 2 nodes → store as time series.
2. Stage 3: Random Forest forecasting service consuming the time series, producing threshold-breach predictions with a lead time.
3. Stage 4: load balancer / router component that consumes forecast alerts and reroutes simulated workload between nodes.
4. Stage 1: package the above as an "agent" deployable via OS-standard APIs, formalize the data-layer isolation boundary.
5. Dashboard (3.1 A/B/C): real-time grid map + savings/ESG report + alert threshold config, wired to live data from steps 1–3.

---

## 6. Open Questions to Resolve Before/During Build

1. Tech stack (backend language, frontend framework, DB/time-series store)?
2. Target OS for the agent — Windows, Linux, or both? What hardware-telemetry API/library per OS?
3. 2-node or 3-node PoC (report says 2-node is current scope; §2's example mentions a 3rd node)?
4. What is the "workload" being rerouted in the PoC — real requests, a synthetic load generator, or simulated jobs?
5. Random Forest training data: real collected telemetry, synthetic/simulated overheating scenarios, or both?
6. Formulas for kWh saved / cost conversion / CO2 reduction — need a defensible methodology for the ESG report.
7. Deployment target for the dashboard (local web app, cloud-hosted, etc.)?

---

*Use this document as the build brief. Where marked [ASSUMPTION], make and document a reasonable decision, but do not silently invent requirements outside the report's actual scope (Stages 1–4, and dashboard features A/B/C) — those are fixed by the report and should not be altered.*
