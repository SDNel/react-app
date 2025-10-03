# UI Workspace Lab (Isolated)

Purpose: explore the Premiere-style workspace (menus, docked panels, workspaces, transactions) **without touching current FunctionVisualizer code**.

- No imports from `/src` or existing viz/controller.
- Uses mocks for Registry, Controller, and a minimal Viz Engine.
- Mirrors the UI Outline principles: panel layout, transactions, origin stamps, workspace JSON.  
  See `specs/` and `workspaces/`. 

How to try:
- Open `labs/ui-workspace/prototype/index.html` directly in a browser OR
- Run `tools/serve.sh` (macOS/Linux) and open the URL it prints.

Scope:
- Layout scaffold, basic event flow, and presets.
- Rendering is minimal (just to prove notifications & resizing).
- Once stable, we’ll wire these contracts to the real codebase in a separate integration step.
