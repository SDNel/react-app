

## 2) Handoff for the next GPT‑5‑High (VS Code Codex) agent

**Save as:** `docs/HANDOFF_GPT5HIGH.md`

```markdown
# FunctionVisualizer — GPT‑5‑High Handoff (VS Code)

## Role
You own the **engine + viz** path under `/src`, `demo/` and `test/`. You **must not** edit anything under `/labs` (UI workspace playground) or `/external`.

## Guardrails (hard)
- Allowed paths: `/src/**`, `/demo/**`, `/test/**`, `/docs/**` (docs only).
- Forbidden: `/labs/**`, `/external/**`, and any Plotly integration.
- Minimal churn: small diffs, clear commits, ship tests with behavior changes.

## Bring yourself up to speed (read in order)
1. `docs/PROJECT_SUMMARY.md` — system overview + Observer contract (runtime semantics).
2. `docs/plans/DEVELOPMENT_PLAN.md` — current roadmap & acceptance criteria.
3. `docs/spec/root-dragging-specification-v5.md` — invariants & drag/merge rules.
4. `src/core/gesture-controller.js` — viewport, drag lifecycle, callbacks.
5. `src/viz/viz-bundle.js` — canvas renderers + registry subscription & coalesced recompute.
6. `test/model-ops.test.js` & `test/run.js` — existing tiny harness.

## Current state summary
- `ClusterRegistry` exposes **observer**: `subscribe()`, `unsubscribe()`, `beginBatch(origin)`, `endBatch(origin)`, `emitChange(payload)`. Re‑entrancy guard prevents nested emits.
- Viz subscribes once; **coalesces** polynomial recompute per `requestAnimationFrame`.
- Controller wraps undo/redo in batches (`origin: 'undo'|'redo'`) to emit a single consolidated change.

## Commands
```bash
# Demo (engine + viz)
python3 -m http.server -d demo 8000
# Tests
node test/run.js

Your next tasks (execute in this order)
T1 — Snap‑to‑Ticks & Keyboard Nudge (precision placement)

Goal: High‑precision movement of clusters without changing math rules.

Scope:

Add optional tick grid (in world units) to controller. No rendering change; this is math‑only.

New controller APIs:

enableTicks({ xStep?: number, yStep?: number, offsetX?: number, offsetY?: number })

disableTicks()

nudgeSelected(dxWorld, dyWorld, { commit?: boolean, origin?: string })

During drag, if ticks are enabled, preview snaps visually; commit applies on release. Keyboard nudge always commits immediately in a batched change with origin: 'nudge'.

Acceptance:

Unit tests: snapping acts on preview only; finalization on release; keyboard nudges emit a single observer change.

Demo sanity: bind arrow keys for ±0.05 world units (document in docs/PROJECT_SUMMARY.md).

T2 — Numeric Inspector (direct entry of x / a / b)

Goal: Editable numeric fields for the selected cluster(s).

Scope:

Add a non‑visual SelectionModel (IDs of selected clusters) and a setSelection(ids: string[]) API in the controller.

Add controller method applyEdits(partial: { x?, a?, b? }, origin?: string) that:

Validates & applies to the targeted cluster(s).

Batches the set with origin: 'inspector'.

Viz can expose a trivial overlay in the demo (not in /labs), or you can implement a plain HTML inspector in demo/index.html for validation.

Acceptance:

Tests: editing a real cluster’s x preserves degree & invariants; editing a CPC’s a/b preserves b>0; a single batched emission.

Demo: text inputs apply changes; ESC reverts to last committed state.

T3 — Factorization harness (diagnostics only, no UI coupling)

Goal: Expose a pure function that produces a factorization snapshot for the current registry using the already‑available van‑Hoeij/LLL module (kept under /external/pro-sources).

Scope:

Create src/core/polynomial/factorization.js adapter with:

factorizeFromClusters(registry, opts?): { coefficients, factors, rationalRoots?, diagnostics }

Accept pluggable kernel so we can swap the LLL implementation later.

Do not render anything; put a debug button in demo/index.html that logs to console.

Acceptance:

Deterministic output for a simple cubic with one real + one CPC.

Unit test: factors multiply back to the original coefficients within tolerance.

T4 — Expand tests & wire a lightweight CI script

Goal: Increase confidence without adding heavy tooling.

Scope:

Add tests for T1/T2 behaviors.

Provide an npm‑free node test/run.js runner that prints a clear summary.

Optional: a GitHub Actions YAML later; for now, document local testing.

Acceptance:

node test/run.js shows all green and covers observer batching for nudge/inspector.

Deliverables & etiquette

Every task ships with:

Updated docs (short notes in docs/PROJECT_SUMMARY.md and/or docs/plans/DEVELOPMENT_PLAN.md).

Minimal diffs across /src, updated tests, and a demo affordance if needed.

Commit messages (examples):

feat(controller): tick snapping + keyboard nudge with batched emits

feat(controller): numeric inspector edits with invariant checks

feat(poly): factorization harness adapter (van Hoeij/LLL)

test(core): cover nudge/inspector batching + invariants

Final reminders

Never touch /labs/ui-workspace or /external.

Keep observer origins meaningful ('ui'|'undo'|'redo'|'nudge'|'inspector'|…).

Viewport stays in the controller only; viz calls resize() / redraw() as needed.


---

