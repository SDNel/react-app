# FunctionVisualizer — Technical Progress Summary

## TL;DR
We’ve built a two‑pane, canvas‑based polynomial explorer that treats roots as mathematical clusters and keeps the real graph and complex plane in sync while you drag roots, pairs and even the curve itself. The core is a rigorously specified model/operations layer (RC/CPC registry) with a transaction‑based observer, a pane‑aware gesture controller, and a fast canvas visualization engine. We ship a factorization harness with a Van Hoeij (LLL) adapter, a unit test suite, and CI across macOS/Ubuntu and Node 18/20/22. The app already supports independent per‑pane zoom/pan, axis snap with hysteresis, tick‑snapping, keyboard nudges, graph‑locked CPC drags (two modes), horizontal curve dragging, merging/landing/peeling, and an inspector with undo.

The next step is “arbitrary curve dragging.” Thanks to our cluster registry, observer batching, graph‑locked machinery and the polynomial calculator, this is a natural extension: we add a small preview solver that adjusts a (limited) set of cluster parameters to match the requested on‑curve displacement, and commit as one undoable operation.

---

## Technology Stack
- Runtime: Browser (no bundler required for the demo), Node.js for tests (v18–22)
- Language: JavaScript (ES modules where appropriate)
- Rendering: HTML Canvas 2D (HiDPI‑aware, CSS‑pixel contract)
- Tooling: vanilla dev server (`python3 -m http.server`), ripgrep for repo ops
- CI: GitHub Actions (ubuntu‑latest + macos‑latest × Node 18/20/22)

## Architecture (high level)
- Core Model & Ops — `src/core/model-and-operations.js`
  - Data model: cluster‑based roots
    - `RealCluster` RC(x, m) — x on real axis, multiplicity m
    - `ConjugatePairCluster` CPC(a, b, k) — pairs at a±bi, b>0, k pairs
  - Invariants: degree preservation, conjugate‑pair parity, CPC `imag > 0`
  - Operations: peel, lift, merge, landing, degree‑safe canonicalization
  - Observer/Transactions: `ClusterRegistry` exposes `subscribe()`, `beginBatch()/endBatch()`, and emits consolidated change events with origin tags
- Gesture Controller — `src/core/gesture-controller.js`
  - Single source of truth for viewports; now pane‑aware (`complex` and `real`)
  - Transforms: `screenToWorld`/`worldToScreen` per pane
  - Drag lifecycle: preview‑only during move, commit on mouseup (batched)
  - Callbacks: onDragStart/Update/End, onPreviewUpdate, onModeChange, onAxisSnapChange, onMergeTargetChange, onError
  - Undo: snapshot‑based, atomic per operation (also used by inspector/nudges)
- Visualization Engine — `src/viz/viz-bundle.js`
  - `ComplexPlaneRenderer` + `RealGraphRenderer` (canvas 2D)
  - `EventManager`: input dispatch (handles, curve, panning/zooming, keys)
  - `PolynomialCalculator`: builds coefficients from the registry in ascending order, evaluates P(x), and powers most graph ops
  - Adaptive sampling with slope/curvature refinement to avoid visual kinks
  - Always‑visible affordances (CPC curve dot + dashed leader to axis diamond; subtle RC dot)
  - Pane‑overlay debug toggles, FPS overlay, preview curve drawing
- Factorization (diagnostics) — `src/core/polynomial/factorization.js`
  - Numeric factor reconstruction from the cluster registry (exact by design)
  - Optional adapter to Van Hoeij LLL (`external/pro-sources/van-hoeij-lll.js`)
  - Parses descending factors, converts to canonical RC/CPC factors, recomposes to verify
- Demo UI — `demo/index.html`
  - Bottom control bar for adding roots, toggles, inspector, factorization, save/load, fit, undo/redo, graph‑locked mode selector, and Diagnostics
  - Scene save/load (snapshot + viewport), persistent display options via localStorage
- Labs (isolation) — `labs/ui-workspace/`
  - Workspace lab with mocks and a robust keyboard/mouse grid splitter

## What’s Working (feature highlights)
- Independent per‑pane zoom/pan: the complex and real panes are decoupled and remember their pixel scale/offsets independently.
- Selection & Inspector: click to select; inspector edits (RC.x and CPC a/b) are clamped (b>0) and undoable.
- Keyboard nudges: arrow keys nudge selected roots; Shift for larger steps.
- Axis Snap (with hysteresis): visual snap during drag, actual conversion on release.
- Graph‑Locked CPC Drag — two modes:
  - Option 1 (default): anchor at x=a. The on‑curve dot is (a, P(a)); leader is vertical. Dragging adjusts `b` so the curve point follows the cursor.
  - Option 2 (toggle): anchor at nearest extremum x* (solves P′(x)=0 near a). The on‑curve dot is (x*, P(x*)); leader points to x*; dragging adjusts `b` maintaining P(x*, b)=y_target.
- Always‑visible affordances: purple curve anchor dot and dashed leader connecting the diamond on the x‑axis to the controllable point on the curve; subtle RC dot.
- Merging/Landing/Peeling and Pair Lift:
  - Deterministic tie‑breaking; proper metrics for CPC merges; landing converts CPC→RC; lift reduces RC multiplicity (−2) and creates CPC with clamped `b`.
- Tick Snapping (optional): math‑only snapping during preview + commit; Alt for nice‑step snapping while dragging.
- Preview vs Commit model: the registry is never mutated during drags; dashed preview is drawn; on release we batch changes and emit exactly once.
- Horizontal Curve Drag (Real pane): click near the curve to translate the polynomial by Δx (RC.x += Δx, CPC.a += Δx; `b` unchanged), with a dashed preview `Q(x) = P(x − Δx)` and undoable batched commit. Complex pane updates automatically via the registry.
- Diagnostics: a button dumps the registry clusters and current coefficients; curve‑drag commits log start/end and auto‑correct any outliers if found.
- Sampling improvements: denser base segments and slope/curvature‑based refinement, eliminating V‑shaped artifacts around extrema.

## Codebase Overview (file map)
- Core
  - `src/core/model-and-operations.js` — RC/CPC classes; ClusterRegistry with observer/batching; operations; tolerances & snap constants
  - `src/core/gesture-controller.js` — controller‑only build, callbacks, undo
- Visualization
  - `src/viz/viz-bundle.js` — Canvas renderers, EventManager, AnimationManager, PolynomialCalculator, registry subscription, preview machinery, and graph‑locked math
- Polynomial and Factorization
  - `src/core/polynomial/factorization.js` — factor harness, Van Hoeij adapter, recomposition checks
  - `external/pro-sources/*.js` — Van Hoeij LLL, polynomial‑pro references
- Demo & Labs
  - `demo/index.html` — controls, seeds, toggles, save/load, diagnostics
  - `labs/ui-workspace/prototype/*` — mock‑based lab (no imports from `/src`)
- Tests & CI
  - `test/*.test.js`, `test/run.js` — unit tests (ops, controller, nudges, inspector, factorization)
  - `.github/workflows/node-tests.yml` — CI matrix (Ubuntu+macOS × Node 18/20/22)

## Notable Design Choices / Innovations
- Cluster Registry (truth over time)
  - We represent roots as clusters (RC/CPC). This encodes conjugate roots by construction (no “mirror bookkeeping”), preserves total degree, and makes operations deterministic.
  - The registry exposes a small observer API with batching/transactions and origin stamps (`ui`, `controller`, `graph`, `undo`, etc.) so downstream consumers coalesce work and avoid feedback loops.
  - Snapshots make undo and scene save/load trivial; transaction boundaries ensure heavy recomputes (e.g., polynomial sampling) happen once per operation.
- Drag Contract (preview vs commit)
  - We never mutate the registry during drags; overlays freeze; we render a preview only. On mouseup we batch‑commit, run canonicalization, and recompute polynomial. This keeps the app responsive and logically correct.
- CPC Graph‑Locked Mapping (two modes)
  - We formalized both “anchor at a” and “anchor at nearest extremum x*” variants and implemented them with on‑curve affordances and dashed leaders. The Option‑2 path included a small Newton solver for P′(x)=0 and a mapping for `b` under either anchor.
- Factorization Harness with Van Hoeij Adapter
  - Numeric factors come directly from the registry (exact by construction); when the Van Hoeij LLL kernel is available, we parse descending‑order factors, convert to canonical RC/CPC form, and recompute coefficients to verify.

## Current State (developer‑friendly)
- Two canvases with independent transforms and input routing
- Robust RC/CPC operations and test coverage
- Inspector + Keyboard nudges + Tick snapping + Axis snap with hysteresis
- Graph‑locked CPC and RC drags with always‑visible affordances
- Horizontal curve dragging (translate), with dashed preview, batched commit and undo
- Diagnostics for registry/coeffs; curve‑drag emits structured logs
- CI is green across OS/Node versions

Known Issues / Recent Fixes
- Rare “ghost” overlay in the complex pane after curve drags: mitigated by clearing viz overlay state when curve dragging starts; batched translate uses a stable snapshot and verifies post‑commit consistency. Diagnostics added for targeted repros.

## Why “Arbitrary Curve Dragging” Is Straightforward Next
We’ve already built the hardest parts: precise registry transactions, fast pane‑aware rendering, stable preview/commit semantics, and a polynomial calculator that gives us P(x) and derivatives cheaply. The remaining work is a thin preview solver that maps a curve delta into small changes of cluster parameters while preserving invariants.

### Proposed Approach (incremental)
1) Anchor and Target
   - On curve drag start, record the anchor x (and optionally local shape constraints like slope if we want higher‑order fidelity).
   - At each mouse move, compute the target y (cursor world y).
2) Local Jacobian
   - Compute partials of P with respect to a small set of parameters around the anchor (∂P/∂x for nearby RCs; ∂P/∂a and ∂P/∂b for nearby CPCs; optionally weight by proximity/degree for stability).
   - We already evaluate P(x) efficiently and we’re calculating P′ for extremum anchoring; extending to a Jacobian is straightforward.
3) Solve for Δparams
   - Solve a tiny linear (possibly least‑squares) system so that P(x, params+Δ) ≈ y_target under constraints (e.g., keep b>0, preserve degree). During preview, clamp and accumulate Δ on top of initial values.
4) Commit
   - On release, batch‑apply the parameter deltas to the registry (single transaction) and recompute polynomial.

We already have:
- Stable preview pipeline (dashed curve; no registry mutation until commit)
- Batched/undoable commit primitives with origin tags (no feedback loops)
- Graph‑locked CPC drag (Option 1/2) showing how to invert constraints into parameter updates on the fly
- Diagnostics and tests to validate invariants and performance

### Extensions / Options
- Start with “adjust one CPC under the cursor” (minimal DOF), then allow distributing corrections across the nearest k clusters (weighted) for smoother global moves.
- Optionally add slope preservation (match P and P′ at the anchor) by solving a 2×n linear system against (Δa, Δb, Δx_i, …).

---

## Developer Notes (how to run)
- Local demo: `python3 -m http.server 8011` → open `http://localhost:8011/demo/index.html`
- Tests: `node test/run.js` → expect all green
- Common controls:
  - Add roots (real/complex), Fit, Undo/Redo, Factorize (Van Hoeij toggle)
  - Graph‑Locked mode: At x=a (default) or Nearest extremum
  - Tick Snap, Axes/Grid/Cursor toggles; Diagnostics button (registry/coeffs dump)
  - Inspector: click a root to edit X (RC) or A/B (CPC) with Enter to commit
  - Drags: RC/CPC handles or the purple on‑curve dot; click near the curve to translate horizontally

## Files You’ll Likely Open First
- `src/core/model-and-operations.js` — cluster model, registry, ops
- `src/core/gesture-controller.js` — controller‑only build, callbacks, undo
- `src/viz/viz-bundle.js` — renderers, event manager, curve/CPC logic, sampling
- `src/core/polynomial/factorization.js` — factorization harness + Van Hoeij adapter
- `demo/index.html` — feature toggles and UI controls
- `test/*.test.js` — quick feel for invariants and behavior

---

If you’d like to review or profile a specific interaction (e.g., graph‑locked mode switching or curve dragging), enable the Diagnostics button and watch the console for detailed, structured logs.

