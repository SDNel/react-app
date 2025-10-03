# Curve Dragging — Detailed Plan (Preview‑First, Graph‑Primary)

Status: design document for the next developer. No code changes in this file.

## Goals

1) Add green CPC‑anchor dots on the real graph pane at `x = a`, and allow dragging them (same behavior as the purple diamond today).
2) Add a “rigid curve drag” interaction in the real pane: user can drag the entire curve in screen space; the curve follows the cursor smoothly, and we simulate the root behavior live.
3) Keep the registry unchanged during drag (preview only). On mouseup, commit once, recompute accurately (numeric first; optionally refine with Van Hoeij).
4) Independent per‑pane zoom/pan must remain intact (already implemented).

## Architecture Recap (what exists)

- Two canvases (`complexCanvas`, `realCanvas`).
- Controller is the only viewport authority with per‑pane viewports: `complex`, `real`.
- `VisualizationEngine` orchestrates: subscribes to registry, computes polynomial coefficients (`PolynomialCalculator`), renders via `ComplexPlaneRenderer` and `RealGraphRenderer`.
- Real‑pane has handle dragging (RC blue dot; CPC diamond). Option‑1 graph‑locked CPC drag is implemented: anchor at `x = a`, derive `b` from `y_target`.
- Preview vs commit is in place: during drag, draw a dashed preview; on mouseup, commit a single batched change.

## Conceptual Model for Rigid Drag

- During real‑pane background drag, we translate the polynomial in world space by `(dx, dy)` and draw the translated curve as a dashed preview. We do not mutate the registry.
- Let the current polynomial be `P(x)` (ascending coefficients). The rigid translation is:
  - Horizontal: `P(x − dx)`
  - Vertical: `P(x − dx) + dy`
- We compute coefficients of `Q(x) = P(x − dx) + dy` per frame (cheap for moderate degrees) and render `Q` as the preview.
- While dragging, we also simulate “live roots” for visuals only: 
  - Real roots (blue): find x‑axis crossings of `Q` in the visible range.
  - CPC anchors (green): evaluate `Q(a_k)` under each CPC anchor `a_k`.
  - Complex plane (ghost): approximate complex roots of `Q` with a light numeric solver (few iterations) and draw ghosts.
- On mouseup, build the final `Q`, compute numeric roots, convert to clusters (RC/CPC), and perform a single batched registry update. Optionally run Van Hoeij afterward to refine.

## Math Details

### A) Coefficient shift: `P(x − dx)` (ascending powers)
Given ascending coefficients `c[0..n]` where `P(x) = c[0] + c[1]x + ... + c[n]x^n`:
- Define `Q_base(x) = P(x − dx)`. One way:
  - For each term `c[k]*(x − dx)^k`, expand via binomial theorem and accumulate into new coeffs.
  - Complexity `O(n^2)`; for typical degrees (≤ 12) this is fine at 60 fps.
- Vertical shift: `Q(x) = Q_base(x) + dy` means `Q[0] += dy`.
- Implementation: create a small helper `shiftCoefficientsAscending(coeffs, dx, dy)`.

### B) Real roots (blue) in preview
- Visible x‑range comes from the real pane viewport. Sample `Q(x)` on an adaptive grid (we already have adaptive sampling for the curve). Detect sign changes and bracket zeros; run 1–2 Newton steps to refine.
- Draw blue dots at each bracketed zero.

### C) CPC anchors (green) in preview
- For each CPC anchor `a_k` from registry, evaluate `Q(a_k)` per frame; draw a green dot at `(a_k, Q(a_k))`.
- When `|Q(a_k)|` is very small (near the axis), add a glow to foreshadow landing.

### D) Complex roots (ghost) in complex pane (optional, preview only)
- Use a light DK/Aberth solver with a small iteration budget (e.g., 5–8) to approximate roots of `Q`. Degrees are small; this is fast. Draw ghost markers with low alpha.
- Throttle to ≤ 30 fps if needed; skip frames if dragging fast.

### E) Commit (accurate update)
- On mouseup, compute final `Q` coefficients via `shiftCoefficientsAscending` and run a numeric root finder (full budget) to get roots.
- Convert numeric roots to clusters:
  - Group near‑real roots to RC with multiplicities (threshold `|imag| < ε`, cluster by proximity).
  - Group remaining complex roots into conjugate pairs: `(a ± bi)`, compute `a = Re`, `b = |Im|`, count multiplicity.
- Apply a single batched registry update (`origin: 'graph-translate'`): either by `restoreSnapshot` or by editing clusters to match the snapshot.
- Optionally run Van Hoeij in a timeout/idle to refine factorization and update the equation display.

## UI/UX Plan

- Real pane shows:
  - Solid curve (`P`), dashed preview curve (`Q`) while dragging.
  - Blue dots at real roots (zeros of `Q`).
  - Green dots at CPC anchors `(a_k, Q(a_k))`; the purple diamond remains at `(a_k, 0)`.
  - When a green dot is near the axis, add a glow; passing through the axis, show a double‑root cue.
- Complex pane shows (optional during preview):
  - Ghost roots of `Q` at lower alpha.
- Interaction states:
  - Drag on green dot: same as today (Option‑1 CPC mapping) and uses the same dashed preview.
  - Background drag: rigid curve drag; dashed preview follows cursor; blue/green/ghost update live.
  - Mouseup: commit once; overlays update; dashed preview cleared.

## Implementation Steps (files and functions)

1) Math helpers
   - Add `shiftCoefficientsAscending(coeffsAsc, dx, dy)` in a lightweight utility (e.g., `src/viz/preview-math.js` or inside `VisualizationEngine` if you prefer to avoid a new file). Keep it pure and tiny.
   - Optional: add a tiny numeric root finder for preview (real zeros bracketing and a 2–3 step Newton). Complex preview can be added after the basics.

2) Green CPC anchor dots
   - `RealGraphRenderer.render` → after drawing the curve(s):
     - For each CPC in `registry.clusters`, evaluate `Q(a_k)` (use preview coeffs if present, else base coeffs) and draw a green dot at `(a_k, y)`.
   - `EventManager._hitGraphHandle` → include green dot hit test (same tolerance as diamond). On mousedown over green, start CPC drag as for the diamond.

3) Rigid curve drag interaction
   - `EventManager._mouse` (real canvas):
     - On mousedown not over any handle, start `graphTranslate` mode; record `startWorld` from real pane and set `dx = dy = 0`.
     - On mousemove: compute current world cursor; update `dx = current.x − start.x`, `dy = current.y − start.y`.
       - Call `VisualizationEngine.setGraphPreviewTransform({ dx, dy })`.
     - On mouseup: call `VisualizationEngine.commitGraphPreviewTransform()`; this performs the numeric recompute → clusters → registry batch update, then clears preview.
   - `VisualizationEngine`:
     - Keep base coeffs in `this.poly.coefficients` (from registry) and compute preview coeffs via `shiftCoefficientsAscending`.
     - `setGraphPreviewTransform` sets `_previewGraphCoeffs` for the real renderer and optionally triggers ghost roots in complex pane.
     - `commitGraphPreviewTransform` builds final `Q`, runs numeric root mapping to clusters, performs registry batch update, then `clearGraphPreview`.

4) Preview features (optional for v1)
   - Real zeros (blue) along the dashed preview:
     - Use the existing adaptive sample points to find sign changes; draw a small blue dot at each zero (refine with one Newton step).
   - Ghost complex roots (low alpha) in the complex pane (compute at ≤ 30 fps while dragging).

5) Clamping and guards
   - Keep `min b` clamp (`CPC.imag > 0`) for all CPC computations.
   - If `Q(a_k)` near zero (|y| < ε), show a double‑root cue; do not mutate registry until commit.
   - Degree preservation checked on commit (the cluster conversion must produce the same degree as `Q`).

6) Acceptance & toggles
   - Add a dev toggle in the demo to enable “rigid curve drag” (default ON). Ability to disable helps with demos and debugging.
   - Keep `debugViewports` toggle OFF by default once merged; leave it ON during development for verification.

## Files to Touch (and how)

- `src/viz/viz-bundle.js`
  - EventManager: add background drag path for real pane (`graphTranslate`), hit test for green dots, calls to `setGraphPreviewTransform` / `commitGraphPreviewTransform`.
  - RealGraphRenderer: render green CPC anchors from `Q`, render blue zeros for `Q` (optional), draw dashed preview curve.
  - ComplexPlaneRenderer (optional): render ghost roots from preview (low alpha); otherwise no change.
  - VisualizationEngine: hold preview transform and coefficients; preview compute; final commit (numeric roots → clusters → batch update). Provide minimal math helpers if not in a separate file.
- `src/core/gesture-controller.js`
  - No registry changes during preview. On commit, use controller’s `applyEdits` or `restoreSnapshot` inside a batch. Controller’s viewport APIs stay unchanged.
- `src/core/polynomial/factorization.js`
  - No changes required for preview; used on commit optionally (Van Hoeij refinement step).

## Performance Budget

- Target 60 fps; fall back to 30 fps if needed:
  - Coeff shift (`O(n^2)`) is cheap for typical degrees.
  - Real zeros: use adaptive sampling + one Newton step → very fast.
  - Complex ghost roots: throttle to every other frame or lower iterations; skip entirely if CPU budget exceeded.
- Coalesce updates per frame (we already coalesce `_polyDirty`).

## Edge Cases

- Very small `Q(a_k)` (anchor near axis): avoid flicker by pinning the green dot at y=0 with a glow cue and only switch marker types on commit.
- Large dx,dy drags: limit viewport extents or fade preview if completely out of view.
- Extreme degrees: preview can hide ghost roots for high `n`; still render dashed curve.

## Tests

- Unit: `shiftCoefficientsAscending` (round‑trip tests; verify `P(x − dx) + dy` correctness on polynomials of degrees 1–5 with random coefficients).
- Unit: CPC anchor evaluation: for seeded clusters, verify `Q(a)` computed from preview matches direct evaluation via Horner.
- Unit (optional): Real zeros bracketing/refinement on simple `Q` where roots are known.
- Integration (manual):
  - Drag green dot: same behavior as diamond; dashed preview; commit updates `b` and overlays.
  - Background drag: dashed preview follows cursor; blue/green/ghost update live; commit once; overlays update.
  - Complex pane remains independent (no transform coupling).

## Rollout Plan

1) Implement green dots + hit testing (no breaking changes).
2) Add rigid curve preview: coeff shift + dashed preview; no ghost roots yet.
3) Add real zeros (blue) during preview.
4) Add ghost complex roots (optional) throttled.
5) Commit pipeline (numeric → clusters → batch update) with basic tests.
6) Cleanup toggles/logs; finalize docs and tests.

## Non‑negotiables / Constraints

- Do not modify `/external` or `/labs`.
- Keep controller as the viewport authority (pane‑aware transforms).
- Preserve degree and invariants (CPC imag > 0) on commit; preview may show approximations but must not mutate registry.
- Keep console clean; overlays gated behind dev toggles.

## Developer Notes

- Start small, keep PRs reviewable: 
  - PR1: green dots + hit testing.
  - PR2: coeff shift + dashed preview.
  - PR3: blue zeros + commit pipeline.
  - PR4: ghost complex roots + polish.
- Use the existing observer batching (`beginBatch/endBatch`) to ensure single commit events.
- Prefer pure helpers (no stateful singletons) for all preview math.

---

If anything in this plan is ambiguous, read: `docs/HANDOFF_SESSION.md` (current status), then `src/viz/viz-bundle.js` (EventManager + renderers) and `src/core/gesture-controller.js` (pane viewports, drag lifecycle) to ground yourself in how preview/commit flows are currently done.

