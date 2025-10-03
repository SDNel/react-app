# Project Summary (FunctionVisualizer)

## Scope
Interactive polynomial root-dragging with two views (Complex Plane + Real Graph) and live equation/factors.
- Real clusters: `RC(x, m)`
- Conjugate clusters: `CPC(a, b, k)` with `b > 0`, representing k pairs at (a±bi)
- Degree invariants preserved across all operations.

## Phase 1–2 (Core Model & Operations)
- Registry + operations for merge/peel/lift/landing; pixel-based tolerances; AxisSnap with hysteresis.
- Degree preservation + conjugate parity by construction.

## Phase 3 (Gesture Controller)
- Single source of truth for viewport: `pixelScale`, `viewportOffset`, `worldToScreen`, `screenToWorld`.
- Callbacks: `onDragStart/Update/End`, `onPreviewUpdate`, `onModeChange`, `onAxisSnapChange`, `onMergeTargetChange`, `onError`.
- Drag lifecycle: preview-only during drag; commit on release (axis snap → lift/peel/move → merges → canonicalize).

## Phase 4 (Canvas Visualization)
- `src/viz/viz-bundle.js`: ComplexPlaneRenderer + RealGraphRenderer (Canvas 2D), Performance monitor, EventManager, AnimationManager, PolynomialCalculator.
- CSS-pixel contract: canvases use HiDPI transforms; controller transforms use CSS pixels (not device pixels).
- CPC halves placed by `worldToScreen(a, +b)` and `worldToScreen(a, -b)`.
- No Plotly in this build to avoid selection overlays.

## Demo
- `demo/index.html` loads exactly three scripts in order:
  1) `../src/core/model-and-operations.js`
  2) `../src/core/gesture-controller.js`
  3) `../src/viz/viz-bundle.js`

## Non-negotiables
- Controller is the only viewport authority.
- AxisSnap constants are **screen pixels**.
- Draw/clear extents are **CSS pixels**.
- Drag recompute happens on **release** (commit); non-drag buttons may call a recompute explicitly.

## Registry Observer Contract (Runtime)

- Public API on `ClusterRegistry` (runtime):
  - `subscribe(listener): () => void` — registers a listener for change events (listener MUST NOT mutate the registry).
  - `unsubscribe(listener)` — removes a listener.
  - `beginBatch(origin?: string)` / `endBatch(origin?: string)` — wraps multiple mutations; emits exactly one consolidated event at `endBatch`.
  - `emitChange(payload?: object)` — emits a change immediately when not batched; inside a batch it collects payloads.
- Event shape: `{ type: 'change', origin?: string, changes?: Array<any>, payload?: any, ts: number }`.
- Semantics:
  - Non‑batched mutations (add/remove/clear) emit once per op.
  - Batched mutations emit once at `endBatch`, with all payloads coalesced in `changes` and the provided `origin` (e.g., 'ui','controller','load','undo').
  - Re‑entrancy is guarded: listeners that try to re‑emit are ignored while an emit is in progress.
  - Consumers (viz) should coalesce work per frame (e.g., mark dirty and recompute on next RAF).
