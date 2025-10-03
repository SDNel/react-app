# UI Workspace Lab — Specification (Isolated)

**Goal.** Prototype a Premiere‑style UI (menus, dockable panels, workspace presets) **without touching the current FunctionVisualizer code**.  
**Scope.** The lab is self‑contained under `labs/ui-workspace/` and uses **mocks** for registry, controller, and visualization.  
**Non‑goals.** No imports from `/src`; no changes to existing model/ops/controller/viz.

---

## 1) Isolation & directories

- **Never** import from `/src`. The lab runs on its own ES modules:
  - `labs/ui-workspace/mocks/` — mock registry/controller/viz
  - `labs/ui-workspace/workspaces/` — JSON workspace presets
  - `labs/ui-workspace/specs/` — this spec & Panel SDK
  - `labs/ui-workspace/prototype/` — simple HTML/JS harness to exercise the lab
- Running the lab must not mutate `/src`, project state, or global namespaces used by the main app.

---

## 2) Event contract (registry notifications)

We use a minimal, deterministic schema with **origin stamps** and **transactions**:

```ts
type ChangeOrigin = 'ui' | 'controller' | 'external';

type AtomicChange =
  | { type:'add';    id:string; cluster:any; origin:ChangeOrigin }
  | { type:'remove'; id:string;              origin:ChangeOrigin }
  | { type:'update'; id:string; fields:Record<string,unknown>; origin:ChangeOrigin }
  | { type:'clear';                      origin:ChangeOrigin };

type RegistryChange =
  | AtomicChange
  | { type:'batch'; origin:ChangeOrigin; changes: AtomicChange[] };
