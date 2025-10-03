# Handoff — Current Session Summary (FunctionVisualizer)

Location: `docs/HANDOFF_SESSION.md`

What we completed in this session
- Core fixes and features
  - T1: Tick snapping + keyboard nudge (arrows); Alt snap during drag; clamp CPC imag > 0 on commit.
  - T2: Numeric Inspector (X/A/B) with `applyEdits`, selection model, selection highlight ring.
  - T3: Factorization harness and demo button; Van Hoeij/LLL adapter (no external edits), toggle to use VH.
  - Degree‑safety: hardened `liftPair` (batch + clamp + self‑correct small deficits).
- Visualization and UX
  - Canvas viz stable; dashed preview overlay for root drags; merge/axis hints; brighter real‑graph curve.
  - Real‑graph interaction: handles on x‑axis (blue RC dot, purple CPC diamond); smooth preview curve while dragging; commit on mouseup.
  - Independent per‑pane viewports (Controller‑owned): real and complex panes zoom/pan independently; EventManager wheel/pan/pinch use pane‑specific setters.
  - Complex pane uses complex transforms end‑to‑end; real pane uses real transforms end‑to‑end (axes/grid no longer drift).
  - Graph‑locked CPC drag (Option 1): anchor at x=a; b solved from y_target via Q(a); dashed preview; commit on mouseup.
  - Shortcuts overlay and small UI polish; equation/factors overlay enabled by default.
- Tests and CI
  - Added node tests for observer batching, ops invariants, nudges, inspector edits, factorization, VH adapter.
  - CI: GitHub Actions matrix (Ubuntu+macOS × Node 18/20/22); docs/TESTING.md for local runs.

Key decisions and behavior
- Preview vs commit: During any drag we do not mutate the registry; overlays freeze; we render a preview only. On mouseup we batch‑commit and recompute polynomial; VH runs after commit.
- Graph primacy (initial): For graph handles we preview the curve live; RC.x follows cursor in real pane; CPC.b is solved from y_target at x=a with proper clamping. Option 2 (anchor at nearest extremum) staged next.

Repository status
- Branch: `feat/pane-viewports-graph-locked` (pushed to origin). Open a PR against `main` to merge these changes. CI (node‑tests) is green on the branch.

Remaining work (next milestones)
1) Independent viewports per pane
   - DONE — verified with dev overlays and ds() helper. Keep Controller as single viewport authority.

2) Graph‑locked drag (Option 1)
   - DONE — CPC anchor at x=a with Q(a); RC follows cursor in real‑pane world; preview per frame; commit on mouseup.

3) (Later) Graph‑locked drag (Option 2)
   - Anchor at nearest local extremum x* (solve P′(x) ≈ 0 on drag start) so the visible lobe peak follows the cursor. Stage after Option 1 feels right.

4) Toggles + polish
   - Optional Tick‑Snap checkbox in the demo (off during graph drag), handle hover highlights, tweak handle hit‑boxes; keep the real‑graph curve bright.
   - Remove temporary debug overlays and console logs once merged.

5) Tests
   - Add unit tests for pane‑aware transforms (real vs complex) and graph‑locked CPC mapping.
   - Keep existing CI matrix; add a quick‑tests workflow if desired.

How to test
- Node: `node test/run.js` (all green as of this handoff).
- Demo: `python3 -m http.server 8000` then open `/demo/index.html`.
  - Try handle drags in real pane; dashed preview shows; commit on mouseup; overlays update.
  - Zoom/pan independently in both panes; overlays in the top‑left show per‑pane scale/offset (dev only).
  - Factorize with/without Van Hoeij (toggle). CI visible under Actions → node‑tests.

---

Next‑Dev Quickstart (Opening Prompt)

Paste this as the first message to the next developer:

“Read `docs/HANDOFF_SESSION.md` and all the files listed there. Follow all instructions carefully. When you have completed this task respond with your recommendations for our next steps.”

Reading checklist (in order)
- Docs
  - `docs/PROJECT_SUMMARY.md`
  - `docs/plans/DEVELOPMENT_PLAN.md`
  - `docs/TESTING.md`
  - `docs/HANDOFF_SESSION.md` (this file)
  - `docs/plans/UI_WORKSPACE_SPEC.md`
  - `docs/plans/UI_MENU_SPEC.md`
  - (If present) `docs/spec/root-dragging-specification-v5.md`
- Core code (read in full)
  - `src/core/model-and-operations.js`
  - `src/core/gesture-controller.js`
  - `src/viz/viz-bundle.js`
  - `src/core/polynomial/factorization.js`
  - `demo/index.html`
- Tests (to understand behavior)
  - `test/model-ops.test.js`
  - `test/controller-registry.test.js`
  - `test/t1-nudge-ticks.test.js`
  - `test/t2-inspector.test.js`
  - `test/t3-factorization.test.js`
  - `test/t3-vanhoeij-adapter.test.js`
- External orientation (read‑only)
  - `external/pro-sources/van-hoeij-lll.js`
  - `external/pro-sources/pro-polynomial-engine.js`
  - `external/pro-sources/polynomial.js`

Run & verify (local)
- Tests: `node test/run.js` → expect all green.
- Demo: `python3 -m http.server 8011`, open `http://localhost:8011/demo/index.html`.
  - Independent zoom/pan per pane (verify with dev overlays in top‑left).
  - RC handle drag (blue dot, real pane): dashed preview follows the cursor; commit on mouseup; overlays update only on commit.
  - CPC handle drag (purple diamond, real pane): “graph‑locked” Option 1 (anchor at x=a) — the lobe under the diamond follows the cursor; commit updates `b` only.
  - Factorize with toggle ON/OFF; van Hoeij adapter logs kernel + factors.

Non‑negotiables / architecture
- Controller is the single viewport authority; now pane‑aware (`complex`, `real`).
- AxisSnap constants are screen pixels; draw/clear extents are CSS pixels.
- Drag: preview only during move; commit on mouseup (batched registry change) → overlays update.
- Do not modify `/external` or `/labs`.
- Preserve degree & invariants (CPC imag > 0) at all times.

Current dev toggles (temporary)
- Debug overlays are enabled by `debugViewports: true` in `demo/index.html` to show per‑pane scale/offset while testing. Turn off by setting `false` when you’re done.
- Temporary console logs exist around wheel/pan and controller setters; remove in cleanup.

Backlog / next steps
1) Cleanup
   - Remove temporary debug overlays/logs; set `debugViewports: false` in `demo/index.html`.
   - Add a “Tick Snap” checkbox in the demo; default OFF during graph drags.
2) Graph‑locked drag — Option 2
   - Anchor at nearest extremum `x*` (few Newton steps on `P′(x)` at drag start) so the visible peak/valley follows the cursor: maintain `P(x*, b) = y_target` during drag; commit on mouseup.
3) Undoability for inspector/nudge
   - Wrap `applyEdits` and `nudgeSelected` in `beginUndoOperation/commitUndoOperation` so edits are undoable.
4) Tests
   - Add pane‑aware transform tests (real vs complex) and unit tests for CPC graph‑locked mapping.
   - Optional “quick-tests” GitHub Action (Ubuntu + Node 20) for fast PR checks, while keeping the full matrix on main.

PR / CI notes
- Current branch: `feat/pane-viewports-graph-locked` (pushed to origin). Open PR into `main`; CI (`.github/workflows/node-tests.yml`) runs a matrix (Ubuntu+macOS × Node 18/20/22).
- After merge, do the cleanup PR to remove overlays/logs.
