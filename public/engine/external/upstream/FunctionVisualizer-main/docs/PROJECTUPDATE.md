2025-09-24 11:44 PDT

# Project Update — FunctionVisualizer (Phase 0–3 + UX Polish)

This document summarizes all changes completed during the recent implementation push. It captures model/controller/viz work, demo UX additions, performance guardrails, and initial tests. The result is a smooth, canvas‑based demo with precise interactions and a configurable overlay.

## Highlights

- Split architecture is in place: model/ops are authoritative in `src/core/model-and-operations.js`; controller is controller‑only.
- Canvas viz for complex plane and real graph with crisp axes, grid, tick marks, crosshair, and live readouts.
- Robust drag lifecycle (preview on drag; commit on release), with merge highlight/ghost, mode badges, and invalid‑operation feedback.
- Save/Load scenes, Undo/Redo UI, Auto‑Fit, and persistent display toggles.
- Polynomial overlay with refined formatting, factor coalescing, and an option to split complex factors into linear terms.
- Coalesced recompute for smooth updates; minimal Node tests to validate invariants.

## Phase 0 — Housekeeping & Wiring

- Demo uses the split path (single model definition):
  - `../src/core/model-and-operations.js`
  - `../src/core/gesture-controller.js`
  - `../src/viz/viz-bundle.js`
- Removed duplicate class declarations in the controller; the canonical model & ops now live in `model-and-operations.js` only.
- Added a lightweight registry observer (subscribe/unsubscribe + beginBatch/endBatch + change events) to keep viz in sync with non‑drag changes.

## Phase 1 — Model & Ops Stabilization

- Snapshot API: `createSnapshot()` and `restoreSnapshot()` emit a single batched change; `getSnapshot()` alias.
- Invariant helpers: `validateInvariants()`, `isConsistent()`, and `assertInvariants(context)` for dev/tests.
- Spec conformance audit (no changes required):
  - Real+Real weighted‑mean merge; CPC gating requires both halves within threshold; tie‑break metric uses max(upper,lower); deterministic tie‑break and shadowing.
  - Axis‑snap timing stays visual‑only during drag; conversion happens on release.

## Phase 2 — Controller Split & Viewport Authority

- Controller‑only refactor; exports `GestureController`, `DragMode`, `DragState`.
- Viewport remains authoritative in the controller:
  - `pixelScale`, `viewportOffset`, `worldToScreen`, `screenToWorld`.
  - Zoom: wheel and pinch; Pan: Space+drag or middle mouse.
- History & auto‑fit:
  - Added redo stack; `undo()`, `redo()`, `hasUndo()`, `hasRedo()`, `getHistoryDepths()`.
  - `autoFit(paddingPx, canvasSize)` centers and scales to include all clusters.

## Phase 3 — Visualization & UX Features

- Complex Plane renderer:
  - Live preview during drag; CPC halves always stay aligned.
  - Axis glow band near the real axis (visual‑only during drag).
  - Merge highlight (green ring) and landing ghost (dashed ring[s]) with weighted landing.
  - Mode badges: “Peeling root” and “Lifting pair (−2)”.
  - Invalid operation feedback: brief red outline and shake.
  - Axes + grid with “nice” tick spacing; precise small ticks offset from labels.
  - Crosshair with centered numeric readout at the intersection; corner readout remains.

- Real Graph renderer:
  - Axes + grid; small tick marks; adaptive sampling.
  - Cursor readout shows `x` and `P(x)`.

- Demo (UI) additions:
  - Save/Load scene (snapshot + viewport) — JSON download/upload.
  - Undo/Redo buttons (with disabled state), Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z/Cmd/Ctrl+Y.
  - Auto‑Fit button and `F` key.
  - Display toggles with localStorage persistence:
    - Merge hints, Mode badges, Overlap separation (default OFF), Axes, Grid, Cursor readout, Crosshair, Equation overlay, Split complex factors.
  - Equation & Factor overlay:
    - Polynomial formatter removes coefficient 1 for non‑constant terms, rounds to 3 decimals, and folds signs.
    - Quadratic omission of `+ 0x` when c₁ ≈ 0.
    - Factor coalescing across separate clusters (within tolerance):
      - Real: `(x − x̄)^M` using multiplicity‑weighted mean and summed multiplicities.
      - CPC: `(x² − 2āx + (ā² + b̄²))^K` using pair‑weighted mean and summed pairs.
    - Optional split of complex factors into linear terms: `(x − (a + ib))^K (x − (a − ib))^K`.

## Performance Guardrails

- Recompute coalescing: polynomial recompute is marked dirty and applied once at the start of the next frame — avoids redundant work during bursts (Add, Load, Clear, Undo/Redo).
- FPS overlay hook added (off by default; can be exposed as a UI toggle if desired).

## Fixes & Edge‑Case Handling

- CPC preview/peel imag is clamped to a tiny positive value when the cursor is exactly on the axis; prevents invalid `imag <= 0` while keeping visual behavior consistent.
- Overlap separation made optional (default OFF) for stable zooming; when enabled, offsets never separate CPC halves and show connectors.
- Clear removes previews/axis glow and resets hover, so no stale visuals remain.

## Minimal Tests (Node)

- Added a tiny test harness with the following checks (run `node test/run.js`):
  - Degree preservation across `liftPair()` and `peelReal()`.
  - Real merge weighted mean.
  - CPC merge gating (both halves must be within threshold).
  - Landing CPC → RC merges into an existing RC at the same x.

## How to Use (Demo)

- Pan: Space+drag or middle mouse; Zoom: wheel; Pinch on touch.
- Drag clusters (Shift to peel); axis glow shows potential landing.
- Toggle Crosshair, Grid, Axes, Readout for precision alignment.
- Use Fit or press `F` to center with padding.
- Save/Load scenes via buttons; Undo/Redo as needed.
- Toggle Equation overlay; choose to split complex factors.

## Known/Deferred Items

- Optional: expose FPS overlay as a demo toggle.
- Optional: Alt/Option snap‑to‑ticks while dragging for exact placements.
- CI: add a GitHub Actions workflow to run the Node tests and (optionally) a lint step.
- Expand unit tests: merge tie‑breaking and shadowing; more numerical edge cases.

## Files of Interest

- `demo/index.html` — demo wiring, controls, overlays, persistence.
- `src/core/model-and-operations.js` — canonical model/ops; observer & snapshot APIs.
- `src/core/gesture-controller.js` — controller‑only; redo, autoFit, helpers.
- `src/viz/viz-bundle.js` — complex plane & real graph renderers; event manager; visualization engine.
- `test/model-ops.test.js`, `test/run.js` — minimal invariants test harness.

## Quick Commands

- Run tests: `node test/run.js`
- Serve demo (one option): `python3 -m http.server -d demo 8000` → `http://localhost:8000/index.html`

