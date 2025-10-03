Fantastic—thanks for the two documents. Here’s a **single, opinionated execution plan** based on what’s already built and documented, with **one optimal path** to the v1 prototype. I’ll start with a crisp status check, then lay out a **step‑by‑step track for GPT‑5‑High (engine & viz)** and a **parallel track for you + me (UI workspace lab)**, each with files to touch, acceptance criteria, and commit scaffolding. I also include a paste‑ready **prompt handoff for GPT‑5‑High** at the end so it can proceed independently while we focus on UI.

---

## Where we are (short, factual)

* **Core architecture is in place**: model/ops are canonical in `src/core/model-and-operations.js`; controller is controller‑only; canvas viz exists and renders both planes with correct drag lifecycle and feedback. A light registry observer exists for non‑drag mutations. Undo/redo and auto‑fit are present.&#x20;
* **Development plan goals** match this direction: Phase‑4 canvas viz synchronized with registry, small test harness, reproducible demo wiring, controlled adoption of polynomial‑pro assets.&#x20;
* **Phase‑4 module structure** and callback wiring were reviewed and approved (v7): controller is sole viewport authority; PolynomialCalculator present; AxisSnap import and axis glow fixed; handler methods implemented.
* **Spec expectations** (undo granularity; snap on release; ratio disambiguation; CPC gating on both halves) are covered by the current behavior and must remain invariant.&#x20;

---

## The optimal path to v1 (two synchronized tracks)

### Track A — Engine & Viz (owned by **GPT‑5‑High**)

> Goal: **Lock the split architecture**, finish the Phase‑4 modules per v7, wire a tiny test harness, and publish a clean demo in `/demo`. This keeps the canvas stack, avoids Plotly, and aligns fully with the spec and your approved plans.

#### A1. Freeze “single source of truth” and clean wiring

**Files:**

* `demo/index.html`
* `src/core/model-and-operations.js`
* `src/core/gesture-controller.js`
* `src/viz/viz-bundle.js` (temporary roll‑up until we split into modules later)

**Work:**

1. Ensure the **demo loads exactly two scripts** in order:
   `../src/core/model-and-operations.js` → `../src/core/gesture-controller.js` → `../src/viz/viz-bundle.js`.
2. Remove any duplicate class definitions from the controller (it should **not** re‑declare model/ops).
3. Keep the light **registry observer** so non‑drag changes repaint correctly.

**Acceptance:**

* No “Identifier ... already declared” errors; adding/removing clusters via buttons updates both views immediately; dragging still commits on release. (Matches update highlights.)&#x20;

#### A2. Lock controller contracts used by viz

**Files:** `src/core/gesture-controller.js`

**Work:**

* Verify/publicly expose **viewport API**: `setPixelScale`, `setViewportOffset`, `worldToScreen`, `screenToWorld`.
* Verify callbacks used by viz: `onDragStart`, `onDragUpdate`, `onDragEnd`, `onPreviewUpdate`, `onModeChange`, `onMergeTargetChange`. (No “phantom” callbacks.)
* Undo/redo granularity remains **one drag = one undo**.&#x20;

**Acceptance:**

* Viz compiles and runs without “missing handler” errors; zoom/pan invariants hold (cursor‑locked zoom). (See plan notes.)&#x20;

#### A3. Implement Phase‑4 modules per v7 (without changing behavior)

**Files:**
Create these under `src/viz/` and move code from `viz-bundle.js` into them (same logic, clearer structure):

* `src/viz/utils.js`
* `src/viz/PolynomialCalculator.js`
* `src/viz/ComplexPlaneRenderer.js`
* `src/viz/RealGraphRenderer.js`
* `src/viz/AnimationManager.js`
* `src/viz/EventManager.js`
* `src/viz/VisualizationEngine.js`

**Work:**

* Use the **approved v7 module structure** and contracts (device vs CSS pixels; controller as viewport authority; AxisSnap import; stable overlap).&#x20;
* PolynomialCalculator updates on **commit** (`onDragEnd` with `committed=true`) and on observer “batch end”.
* EventManager sends **raw screen coordinates** to the controller; viz reads viewport from the controller (no separate viewport).&#x20;

**Acceptance:**

* Swapping `viz-bundle.js` for the new modular files keeps **identical runtime behavior** and performance; no regressions in drag lifecycle or overlap/star layout.&#x20;

#### A4. Minimal browser test harness

**Files:**

* `test/harness/index.html`
* `test/harness/smoke.js`

**Work:**

* Add **smoke tests** (run in browser) that:

  * Seed clusters; call controller zoom/pan; verify **cursor‑locked zoom invariant** (delta < 1e‑6).&#x20;
  * Drag CPC across axis without release → **no type change**; release inside snap band → converts to RC.&#x20;
  * Undo after a complete drag reverts state.&#x20;

**Acceptance:**

* Opening `test/harness/index.html` shows all tests **green** in console.

#### A5. Demo polish and docs

**Files:**

* `demo/index.html`
* `docs/PROJECT_SUMMARY.md` (append “How to run demos & tests”)

**Work:**

* Ensure demo buttons **Add Real**, **Add Pair**, **Clear** all emit batched changes through the registry observer so Complex/Real views update immediately.&#x20;
* Add a one‑screen “help overlay” with shortcuts for zoom/pan/undo.

**Acceptance:**

* Demo behaves like the current build (or better), and instructions are visible in the repo docs.

---

### Track B — Premiere‑style UI Workspace (owned by **You + Me**; isolated in `labs/ui-workspace/`)

> Goal: Ship an isolated, working “workspace” shell (menu bar + docking grid + panel SDK + JSON workspaces). This **must not import `/src`**; we keep mocks and event contracts clean for future integration.&#x20;

#### B1. Panel SDK v0.1 and event schema

**Files:**

* `labs/ui-workspace/specs/PANEL_SDK.md`
* `labs/ui-workspace/specs/EVENT_FLOW.md`
* `labs/ui-workspace/prototype/main.js` (SDK bootstrap)
* `labs/ui-workspace/mocks/*.js` (ensure consistency)

**Work:**

* Freeze the **panel lifecycle** (`init(props)`, `mount(el)`, `dispose()`), **IPC events** (`workspace:load`, `workspace:save`, `panel:select`, `controller:command`), and **panel registration**.
* Ensure `window.__lab = { registry, controller, viz }` stays available in the prototype for quick dev.

**Acceptance:**

* Panels (Complex, Real, Inspector) mount/resize/tear‑off in the prototype; menu emits events; state persists to JSON.

#### B2. Menu → Command map and workspace JSON

**Files:**

* `labs/ui-workspace/specs/PANEL_BEHAVIORS.md`
* `labs/ui-workspace/workspaces/*.json` (Explore, Teaching, Compact)

**Work:**

* Finalize the **menu schema** (File/Edit/View/Workspace/Tools/Window/Help) and map each item to a command ID; store a **workspace JSON schema** that includes **layout**, **visible panels**, and **UI prefs**.&#x20;

**Acceptance:**

* Switching between the 3 sample workspaces rearranges panels accordingly; Save/Load Workspace works.

#### B3. Performance guardrails (UI)

**Files:**

* `labs/ui-workspace/specs/PERFORMANCE_NOTES.md`
* `labs/ui-workspace/prototype/perf.js`

**Work:**

* Add a simple **RAF budget** and layout throttling so docking and resizing stay fluid on large monitors.

**Acceptance:**

* Dock/resize remains smooth; no layout thrash.

> **Important:** we keep the UI lab **fully isolated** until Track A reaches v1; only then do we define a thin “controller adapter” to swap the mocks for the real controller.

---

## Responsibilities & branches

* **GPT‑5‑High (Track A)**

  * Branches:

    * `feat/split-freeze` (A1–A2)
    * `feat/viz-modules-v7` (A3)
    * `feat/test-harness` (A4)
    * `chore/demo-polish` (A5)
  * Each PR must include: summary, files changed, test steps/screens, and note **“no /labs imports”**. (Aligns with plan requirements.)&#x20;

* **You + Me (Track B)**

  * Branches:

    * `lab/panel-sdk` (B1)
    * `lab/menu-workspaces` (B2)
    * `lab/ui-perf` (B3)

---

## “Definition of Done” for v1 prototype

1. **Engine/Viz**: Phase‑4 modularized per v7 with identical behavior to current bundle; demo wired cleanly; smoke tests pass.&#x20;
2. **Spec compliance**: Undo granularity, axis‑snap timing, CPC merge gating, tie‑break rules verified via harness.&#x20;
3. **Docs**: `docs/PROJECT_SUMMARY.md` explains how to run demo and tests; `docs/plans/DEVELOPMENT_PLAN.md` reflects current state.&#x20;
4. **UI Lab**: Menu + docking + panel SDK + 3 workspace JSONs functioning in `labs/ui-workspace/` with mocks only.&#x20;

---

## Paste‑ready handoff for GPT‑5‑High

> **Context**: You have the FunctionVisualizer repo with `src/core` (model/ops + controller), `src/viz` (bundle), `demo/`, `test/`, and `docs/`. Use the split architecture (controller is controller‑only; model/ops are canonical in `model-and-operations.js`) and follow the approved Phase‑4 v7 plan.

**Tasks (do in order):**

1. **A1 — Freeze wiring**

   * Ensure `demo/index.html` loads scripts in this exact order:
     `../src/core/model-and-operations.js`, `../src/core/gesture-controller.js`, `../src/viz/viz-bundle.js`.
   * Remove any model/ops re‑declarations from the controller.
   * Keep the lightweight registry observer so non‑drag changes repaint.

2. **A2 — Controller contracts**

   * Verify/retain viewport API (`setPixelScale`, `setViewportOffset`, `worldToScreen`, `screenToWorld`).
   * Verify callbacks used by viz exist and are wired.
   * Keep **one‑drag = one‑undo** invariant.

3. **A3 — Split `viz-bundle.js` into modules per v7**

   * Create `src/viz/{utils.js, PolynomialCalculator.js, ComplexPlaneRenderer.js, RealGraphRenderer.js, AnimationManager.js, EventManager.js, VisualizationEngine.js}`.
   * Move code from the bundle into those files with identical behavior; controller remains sole viewport authority; **AxisSnap** imported where needed; stable overlap maintained.
   * Replace bundle import in the demo with the new files or keep the bundle for the demo if needed while modules are staged internally—behavior must be unchanged. (Prefer modules.)

4. **A4 — Minimal browser test harness**

   * Add `test/harness/index.html` + `smoke.js`.
   * Tests: cursor‑locked zoom invariant; CPC snap on release; undo after complete drag.

5. **A5 — Demo polish**

   * Buttons `Add Real`, `Add Pair`, `Clear` trigger **batched** registry changes and refresh both views.
   * Add a tiny help overlay with shortcuts.
   * Update `docs/PROJECT_SUMMARY.md` with run instructions.

**Constraints:**

* No imports from `labs/ui-workspace/`.
* No Plotly.
* Controller is sole viewport authority; pass raw screen coords from EventManager and let controller convert.
* Keep pixel constants unscaled (they are already in pixels).
* Keep performance smooth; no regressions.

**PR/commit format:**

* Branch per milestone: `feat/split-freeze`, `feat/viz-modules-v7`, `feat/test-harness`, `chore/demo-polish`.
* Each PR: summary, files changed, test steps/screens, and note **“no /labs imports.”**

**Acceptance:**

* Demo renders and interacts exactly as before (or better); test harness green.

---

If you want, I can also generate the skeleton files for `src/viz/*` (empty module shells with exports and TODO stubs) so GPT‑5‑High can fill them in rapidly without touching signatures.
