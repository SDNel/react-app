

---

# FunctionVisualizer — DEVELOPMENT\_PLAN

## Overview

FunctionVisualizer is an interactive visualization and teaching tool for polynomials (and later other function families). It lets users view the complex root layout and the real graph simultaneously, drag roots and graph elements, and watch the polynomial/equation update in real time. Our immediate objective is to complete a reliable Phase-4 visualization layer (canvas-based), stabilize cross-module integration, and prepare a clean codebase that combines the best parts of the old `polynomial-pro` work with the currently-approved Phase 1–3 core.

This document is the canonical development plan for bringing the repo to a production-quality prototype. Save here: `docs/plans/DEVELOPMENT_PLAN.md`.

---

## High-level goals

* Keep the Phase 1–3 model/ops and controller behavior (spec-compliant).
* Finish Phase-4 canvas viz so it synchronizes with registry changes made outside drag operations.
* Consolidate important polynomial-pro assets (LLL/van-Hoeij, registry patterns) under `external/` → selectively adopt.
* Make the demo reproducible and maintainable (clear script wiring).
* Add a small automated test harness and smoke tests for each phase.
* Prepare the project for collaborative development (branch/PR rules, reviews).

---

## Architecture summary (current canonical pieces)

* **Model & Ops** (`RealCluster`, `ConjugatePairCluster`, `ClusterRegistry`, `ClusterOperations`, `Tolerances`, `AxisSnap`) — core invariants and algorithms.

  * Current canonical implementations found in `src/core/model-and-operations.js` and (duplicated) inside `src/core/gesture-controller.js`. We will choose a single authoritative source.
* **Controller** (`GestureController`) — owns viewport (pixelScale, viewportOffset) and drag lifecycle, undo stack, callbacks.

  * Current in `src/core/gesture-controller.js`. Some versions bundle model/ops; we will split.
* **Visualization (Phase-4)** — canvas-based renderers: `VisualizationEngine`, `ComplexPlaneRenderer`, `RealGraphRenderer`, `EventManager`, `PolynomialCalculator`.

  * Present in `src/viz/viz-bundle.js` and in `external/polynomial-pro-reconstruction/visualization/src/viz/viz-bundle.js`.
* **EnhancedRegistry / Observer ideas** — from polynomial-pro recon (`EnhancedClusterRegistry.js`) — useful for solving registry→viz sync issues.
* **Van Hoeij / LLL factorization** — `van-hoeij-lll.js` (external) — keep as optional external module for factoring diagnostics.

---

## Branching & workflow

* `main` — always deployable, small demo pass. Protect with PRs.
* `develop` — integration branch where features are merged for QA.
* Feature branches: `feat/<short-desc>` e.g. `feat/registry-observer`.
* Use PRs with reviewers and the checklist below.

Suggested minimal PR template (to include in `.github/PULL_REQUEST_TEMPLATE.md`):

* Summary (1-2 lines)
* Files changed
* Testing / How I tested (screenshots, pages)
* Backward compatibility notes
* Reviewer checklist (unit tests, smoke test steps)

---

## Phase roadmap (step-by-step with tests and files)

### Phase 0 — Repo housekeeping (one-time)

Goal: single source of truth for model & controller, folder layout tidy.

Tasks

1. Choose authoritative model & ops file. Recommendation:

   * Keep `src/core/model-and-operations.js` as canonical **model & operations** implemention.
   * Keep `src/core/gesture-controller.js` as **controller-only** (remove embedded duplicate model definitions).
   * If `gesture-controller.js` currently contains model code, refactor it to import/require the model ops file or delete duplicates.
2. Remove duplicate `script` includes from demo pages (keep single-bundle pattern until refactor finished).
3. Move polynomial-pro assets into `external/polynomial-pro-reconstruction/` (already done by consolidate script). Do not copy everything into `src/` — only bring in what you actively reuse.
4. Add `docs/plans/DEVELOPMENT_PLAN.md` (this file) and `docs/PLATFORM_README.md` describing how demos are served.

Files to edit

* `demo/index.html` — verify script order and that only one model definition is loaded.
* `src/core/gesture-controller.js` — remove model duplicates OR split to reference `model-and-operations.js`.
* `src/core/model-and-operations.js` — ensure exports and global names are consistent.

Acceptance tests

* Browser loads `demo/index.html` with **no** `Identifier 'RealCluster' already declared` console error.
* Seeds added in demo appear in both canvases.

---

### Phase 1 — Model & Ops stabilization (spec conformance)

Goal: ensure canonical model/ops follow spec exactly; add unitable invariants.

Tasks

1. Audit `src/core/model-and-operations.js` vs `docs/spec/root-dragging-specification-v5.md` and adopt the canonical logic.
2. Extract constants (Tolerances, AxisSnap) and centralize in that file.
3. Add `ClusterRegistry` methods to support queries and a minimal `getSnapshot()` function for undo/serialize.
4. Add `EnhancedClusterRegistry.js` features selectively:

   * Add `subscribe/unsubscribe` API (lightweight), and `beginTransaction()/commitTransaction()` to coalesce events — see Phase 4 for usage.

Files to edit/add

* `src/core/model-and-operations.js`
* `src/core/cluster-registry-observer.js` (tiny wrapper implementing subscribe/unsubscribe)

Acceptance tests

* Unit: `getTotalDegree()` returns expected sum for test clusters.
* Demo: adding/removing clusters via registry API preserves degree invariants; no exceptions.

Notes: keep API minimal and synchronous for now (no async events).

---

### Phase 2 — Controller split & refactor

Goal: ensure controller is the single viewport authority and is decoupled from model definitions.

Tasks

1. Refactor `src/core/gesture-controller.js` so it **imports** model objects rather than redefining them (or remove duplicate defs).
2. Expose a small, well-documented callback interface:

   * `setCallback(name, fn)` supports `onDragStart`, `onDragUpdate`, `onDragEnd`, `onPreviewUpdate`, `onModeChange`, `onAxisSnapChange`, `onMergeTargetChange`, `onError`.
3. Keep `screenToWorld` / `worldToScreen` and `setPixelScale`, `setViewportOffset`.
4. Add a method to allow controlled registry updates (optional shim): `controller.notifyRegistryChanged(origin)` — used to mark event origin and prevent loops.

Files to edit

* `src/core/gesture-controller.js`

Acceptance tests

* Demo drag lifecycle unchanged.
* Calling `controller.setPixelScale()` updates `operations` pixelScale via `operations.setPixelScale(...)`.
* Controller emits callbacks used by viz.

---

### Phase 3 — Viz integration (Phase-4 canvas)

Goal: finish canvas viz; ensure it updates for *all* registry mutations, not only drag operations.

Tasks

1. Integrate or replace `src/viz/viz-bundle.js` with the Phase-4 visual system (ComplexPlaneRenderer + RealGraphRenderer + VisualizationEngine + EventManager).
2. Wire `VisualizationEngine` to observe registry changes via the minimal observer from Phase 1 (subscribe API).
3. Support two update modes:

   * **immediate visual update** for non heavy operations (mirrors small registry edits).
   * **deferred polynomial recompute**: expensive operations (recomputing coefficients + graph sampling) can be scheduled at the end of the transaction or on `requestAnimationFrame` within a performance budget.
4. Implement registry subscription usage:

   * `registry.subscribe((change) => viz.onRegistryChange(change))`
   * If registry emits batched `beginTransaction` / `commitTransaction`, viz should wait until commit to recompute polynomial sampling.
5. Ensure viz does **not** re-trigger registry mutations in response to registry events (use event origin stamps if necessary).

Files to edit

* `src/viz/viz-bundle.js`
* `src/core/cluster-registry-observer.js` (implement or hook to `EnhancedClusterRegistry.js`)

Acceptance tests

* **Manual**: add/remove/clear clusters via UI buttons; complex-plane and real-graph must update immediately and polynomial recompute on commit.
* **Edge case**: if two registry updates occur in quick succession, viz does not recompute twice unnecessarily (coalesce).
* No feedback loops between viz and registry (no repeated toggling).

Performance expectations (acceptance)

* Visualization update should respect `visualization.performanceBudget` (configurable), and heavy work (polynomial recompute) should be throttled/coalesced.

---

### Phase 4 — Registry observer: fix sync bug (targeted)

Goal: fix “Phase-4 not updating when registry changes outside drag” with a clean, minimal implementation.

Options considered

* Option A: Registry Observer Pattern (recommended).
* Option B: Controller-based notification shim.
* Option C: Polling / repeated check (avoid).

Recommended implementation (Option A, minimal):

1. Add subscribe/emit methods on `ClusterRegistry`:

   * `subscribe(fn)` returns `unsubscribe`.
   * `notify(change)` called by `addCluster`, `removeCluster`, `clear`, `setCluster`, and transaction commits.
   * Optional `notify({ type: 'batch', changes: [...] })` on `commitTransaction`.
2. Add `beginTransaction()/commitTransaction()` on registry to coalesce changes for heavy operations (Clear, batch adds).
3. Ensure `GestureController` still remains the owner of drag-based state; but registry still emits events for all other mutations.
4. `VisualizationEngine` subscribes once to the registry. On notification:

   * If `change.type === 'preview' | 'drag'` then update preview only.
   * If `change.type === 'commit'` or `type === 'batch'` then recompute polynomial and full redraw.
5. To avoid loops, include `origin` metadata on notifications (e.g., `{ origin: 'controller' | 'ui' | 'external' }`). Viz should ignore notifications with `origin === 'viz'`.

Files to edit/add

* `src/core/model-and-operations.js` (or `cluster-registry-observer.js`) — add `subscribe` & transaction methods.
* `src/viz/viz-bundle.js` — add registry subscription and batching logic.

Acceptance tests

* Perform a non-drag registry change: e.g., `this.registry.addCluster(...)` via button — complex plane + real graph update without needing a drag action.
* Test `clear` button: viz clears and real graph resets (polynomial recompute).
* Ensure no infinite loop: viz update does not call registry mutations that cause another update.

Potential risks & mitigations

* **Excessive notifications**: coalesce notifications during transactions; do not notify per sample if many operations happen.
* **Race conditions**: operations are synchronous in this codebase; keep registry notifications synchronous (or use microtask batching) to avoid tricky async states.
* **Performance**: ensure heavy polynomial recompute only runs on `commitTransaction` or via throttled debounce.

---

### Phase 5 — UI & polish

Goal: teacher/student features, better visuals, save/load lessons.

Tasks

1. Add preview target highlights and landing ghosts during drag.
2. Add mode badges and descriptive microcopy for drag modes (Peel, Pair Lift).
3. Add lesson/scene saving (JSON snapshot of clusters + viewport).
4. Add basic tests and example lesson files in `docs/lessons/`.

Files

* `src/viz/*` renderers and `demo/index.html` controls.
* `docs/lessons/`.

Acceptance tests

* Loading a lesson reproduces cluster layout and polynomial.
* Export/import round-trip.

---

### Phase 6 — Tests, CI, packaging

Goal: add small automated tests and CI to prevent accidental regressions.

Tasks

1. Add a minimal test harness:

   * Node-based unit tests for `model-and-operations.js` using Jest or simple node scripts (no heavy setup).
   * Browser smoke tests: HTML pages under `test/` that can load headlessly with Playwright or run manually.
2. Add a GitHub Actions CI job:

   * Lint (ESLint).
   * Unit tests.
   * Build bundle step (if using bundler).
3. Add a `RELEASE.md` with packaging steps for demo.

Acceptance tests

* CI passes on `main` branch for pushes/PRs.

---

## Minimal `subscribe` API sketch (implementation guidance)

Add to `ClusterRegistry`:

```javascript
// simple, synchronous observer
constructor() {
  this.clusters = new Map();
  this.nextId = 1;
  this._subscribers = new Set();
  this._inTransaction = false;
  this._batchedChanges = [];
}

subscribe(fn) {
  this._subscribers.add(fn);
  return () => this._subscribers.delete(fn);
}

_beginTransaction() {
  this._inTransaction = true;
  this._batchedChanges = [];
}
_commitTransaction(origin='external') {
  this._inTransaction = false;
  const batch = { type: 'batch', origin, changes: this._batchedChanges.slice() };
  this._batchedChanges = [];
  this._notify(batch);
}

_notify(change) {
  if (this._inTransaction) {
    this._batchedChanges.push(change);
    return;
  }
  for (const s of this._subscribers) {
    try { s(change); } catch (e) { console.error('subscriber error', e); }
  }
}
```

Call `_notify({type:'add', cluster, origin})` inside `addCluster()` and similar for `remove`, `clear`. For batch operations call `_beginTransaction()`/`_commitTransaction()`.

---

## Tests / smoke checks for each phase (copyable)

**Smoke test A — basic load**

* Serve `demo/` (e.g. `python3 -m http.server -d demo 8000`).
* Open `http://localhost:8000/index.html`.
* Confirm no duplicate declares in console.

**Smoke test B — non-drag update**

* Click “Add Real Root” → complex plane updates immediately.
* Click “Clear” → complex plane clears, real graph resets.

**Smoke test C — drag workflow**

* Drag a CPC near axis; see glow; on mouseup within `AxisSnap.enter`, CPC converts to RC, curve updates on commit only.

**Automated unit tests**

* `ClusterRegistry.getTotalDegree()` for a constructed set.
* `ClusterOperations.landPair()` behavior for simple CPC.

---

## Code-review checklist (for PRs)

* Does the change only touch intended modules?
* Do tests pass locally? (unit & smoke manual)
* Are global names duplicated (no `RealCluster` redeclare)?
* Are new subscribers/coalescing implemented to avoid performance storms?
* Has origin stamped been added where an event may retrigger registry mutation?
* Does the commit message explain why (not just what)?

---


   ```

---

