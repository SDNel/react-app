Save as: docs/HANDOFF_DEV.md

# FunctionVisualizer — Human Handoff

Last updated: {{today}}

## 0) Why this exists
This document lets a new engineer resume work with zero oral history. It explains the project, what already works, the folder map, run commands, the “don’t touch” lines, and exactly what to do next.

---

## 1) Mission (what we’re building)
An interactive math environment for teaching/learning that goes well beyond typical graphing tools:

- **Polynomial explorer** with **root dragging** that is mathematically faithful (RC/CPC clusters, invariant‑preserving merges, van Hoeij/LLL for factoring).
- **Two synchronized views**: complex plane (roots) and real graph (polynomial).
- **Teacher‑grade UX** (Premiere‑style dockable panels & workspaces), lesson capture/replay, later calculus tools.

The repo currently contains:
- A **working Phase 1–3 core** (model, operations, gesture controller).
- A **Phase 4 canvas visualization** that draws complex plane & real graph and listens for changes.
- A separate **UI Workspace Lab** where we prototype the Premiere‑style shell without touching the engine.

---

## 2) What works now (MVP level)
- **Core**: RC/CPC clusters; degree invariants; merges (weighted means with CPC gate on both halves); axis‑snap constants in **pixels**; controller owns viewport (pixelScale, viewportOffset, world↔screen); drag lifecycle + undo/redo.
- **Observer**: `ClusterRegistry` exposes a **hardened observer** with `subscribe()`, `unsubscribe()`, `beginBatch(origin)`, `endBatch(origin)`, `emitChange(payload)`. The viz layer subscribes and coalesces redraws on `requestAnimationFrame`.
- **Viz**: Canvas renderers for Complex plane and Real graph; preview/hover/axis glow; recompute coalesced per frame; no flicker on undo/redo/clear.
- **Demo**: `demo/index.html` wires the single‑bundle controller + viz; keyboard shortcuts for undo/redo/fit.
- **Tests**: `test/run.js` runs a tiny Node harness (observer batching, undo/redo emission, invariants).

---

## 3) Folder map (authoritative)


/demo # Browser demo of engine + viz
/docs # Specs, plans, review docs, this handoff
/labs/ui-workspace # Premiere-style UI playground (isolated!)
/src/core # Model, operations, gesture controller (Phase 1–3)
/src/viz # Phase 4 canvas visualization
/test # Tiny Node test harness
/tools # Utility scripts (e.g., consolidate.sh)
/external # Archived/for-reference (do not ship)


**Do not mix concerns:**
- **/src** = shipping engine & viz.  
- **/labs/ui-workspace** = experimental UI shell; **must not** import from `/src`. (It uses isolated “mock” files.) The current lab entry points are `labs/ui-workspace/prototype/index.html` and `labs/ui-workspace/prototype/main.js`. :contentReference[oaicite:0]{index=0} :contentReference[oaicite:1]{index=1}

---

## 4) How to run

### Engine + Viz demo (shipping path)
```bash
cd /path/to/FunctionVisualizer
python3 -m http.server -d demo 8000
# open: http://localhost:8000/index.html

UI Workspace Lab (Premiere-style shell)
cd /path/to/FunctionVisualizer
bash labs/ui-workspace/tools/serve.sh
# opens http://localhost:8011/prototype/index.html


If you run servers manually, keep in mind:

Never open file:///… module pages directly (CORS errors); always use http://localhost….

If a port is “in use,” find & kill: lsof -nP -iTCP:8011 -sTCP:LISTEN → kill <pid>.

5) Coding guardrails (don’t cross these lines)

Viewport authority lives only in the GestureController (pixelScale, viewportOffset, world↔screen conversion).

Observer API is now the single source of truth for non‑drag sync. If you mutate the registry outside a drag, either:

call the existing methods that already emit, or

wrap a sequence in beginBatch('origin')/endBatch('origin').

No Plotly in shipping viz. Plotly was diagnostic only; keep it in /external.

No coupling between /labs and /src. Labs prototypes must not import engine files.

Minimal churn policy: change as little as possible per PR; keep diffs small and well‑named.

6) Read this in order (≈ 60–90 minutes)

docs/PROJECT_SUMMARY.md — top‑level overview + observer contract

docs/plans/DEVELOPMENT_PLAN.md — phased plan & acceptance criteria

docs/spec/root-dragging-specification-v5.md — math/interaction rules

src/core/gesture-controller.js — viewport, drag lifecycle, callbacks

src/viz/viz-bundle.js — canvas renderers & registry subscription

test/model-ops.test.js & test/run.js — see how we assert batching & invariants

(UI lab) labs/ui-workspace/prototype/index.html & .../main.js — lab entry points. 

index

 

main

7) Your immediate tasks (UI workstream)
UI‑01 — Verify the “white‑out / missing panel / splitter” fix

Goal: Both canvases visible; resizing window keeps content drawn; changing workspace presets keeps canvases dark (no white flash); “Add Real/Pair” buttons in the lab show obvious mock dots and never error.

How to test

Start lab server: bash labs/ui-workspace/tools/serve.sh → open http://localhost:8011/prototype/index.html.

Confirm:

Both Complex (#cx) and Real (#rx) canvases are present and dark.

Resize the browser: canvases remain drawn (no turn‑white, no disappearing dots).

Use workspace preset dropdown: apply Teaching, then Explore, then Compact; canvases remain dark and content re‑sizes.

Click Add Real/Add Pair: mock dots appear (lab mocks).

If anything fails, check:

DevTools Network tab → all mocks/*.js loaded with HTTP 200 (no 404).

DevTools Console → no “Cannot read properties of null (reading 'getContext')”.

The page is served via http://localhost:8011
 (not file:///).

Acceptance: All four checks pass on macOS/Chrome.

UI‑02 — Gutter drag polish (min widths + anchored cursor)

Implement in lab only:

Min pane widths: 25% per side (no collapse).

While dragging, the cursor stays “attached” to the divider and movement is linear (no jumps).

On single‑pane mode (hide Complex or Real), hide the gutter.

Files to modify (lab only):

labs/ui-workspace/prototype/index.html (gutter markup)

labs/ui-workspace/prototype/main.js (drag handlers)

UI‑03 — Preset application robustness

When a preset loads:

Apply viewport options to the mock controller.

Apply panel visibility and split ratio to the lab layout.

Never re‑create the viz instance; call its resize() or redraw() as needed.

8) Risks to watch

Double inclusion of model definitions (only load the single‑bundle controller once in demos).

Re‑entrancy in observer events (the guard drops nested emits; don’t rely on them).

Using file:/// for ES modules → CORS. Always use a local server.

9) Practical PR/commit guide

Branch from main. Conventional commits, e.g.:

fix(lab): keep canvases drawn on resize

feat(lab): enforce min pane widths and anchored gutter drag

Keep each PR to a single concern, with a short test plan in the PR body.

Run node test/run.js before pushing.

10) Glossary

RC: RealCluster, m real roots at x.

CPC: ConjugatePairCluster, k pairs at a±bi (b>0).

Observer: ClusterRegistry change stream (subscribe/beginBatch/…).

Lab: the Premiere‑style UI sandbox in /labs/ui-workspace/ (isolated).