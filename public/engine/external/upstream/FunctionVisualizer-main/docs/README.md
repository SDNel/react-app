# FunctionVisualizer — Documentation

This folder contains specifications, plans, and review notes for the FunctionVisualizer project.

## Structure

- `spec/` — authoritative behavior specs (e.g., root-dragging v5).
- `plans/` — implementation plans and working design docs.
- `review/` — review manifests, fix summaries, open questions.

## UI Workspace Lab (Isolated)

> The **UI Workspace Lab** lives at `labs/ui-workspace/`.  
> It is an isolated playground for a Premiere‑style UI (menus, dockable panels, workspace presets).  
> **It must not import or modify `/src` during MVP.**  
> Contracts defined in the lab (event schema, Panel SDK, workspace JSON) are **targets for later integration** with the real model/controller/viz.

See `plans/UI_WORKSPACE_SPEC.md` for the lab’s specification and acceptance criteria.
