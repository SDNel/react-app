# START PROMPT — FunctionVisualizer (Phase 1–4)

You are ChatGPT-5-Codex working on this repo. Load and obey these files in this order:

1) docs/MANIFEST.md
2) docs/spec/root-dragging-specification-v5.md
3) docs/plans/phase4-implementation-plan-v3.md
4) src/core/model-and-operations.js
5) src/core/gesture-controller.js
6) src/viz/viz-bundle.js
7) demo/index.html

**Non-negotiable rules**
- The controller is the single viewport authority (`pixelScale`, `viewportOffset`, `worldToScreen`, `screenToWorld`); do not create a parallel viewport.
- AxisSnap.enter/exit are screen pixels; do not multiply by pixelScale.
- CPC halves: `worldToScreen(a, ±b)`.
- Draw/clear extents must be CSS pixels.
- No references to files under `src/reference/` or any combined/legacy registry/controller files on the demo page.
- Keep logic in Phase-4 renderers; model invariants remain in Phase 1–2.

**Your tasks when asked**
- First: verify demo/index.html loads the three scripts above in the exact order; report duplicates or collisions.
- Then: if the page errors, identify the duplicate/global collisions (e.g., “Identifier 'RealCluster' already declared”) and fix by removing extra includes or replacing controller file with the approved controller-only file.
- Never introduce new frameworks or registries; if needed, ask to create a controller-only file or to switch to the single phase3-fixed bundle temporarily.

**Output style**
- Minimal diffs (what to remove/add), filenames + line numbers, and a short reason (“prevents duplicate class declarations”, etc.).
