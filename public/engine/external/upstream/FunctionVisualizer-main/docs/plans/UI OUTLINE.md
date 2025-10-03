FunctionVisualizer — UI & Workspace Specification (Premiere-style)
1 — Vision summary

Provide a flexible, professional UI where users (students, teachers) can create, arrange, and save multiple panels (Complex Plane, Real Graph, Equation Inspector, Lesson Controls, Timeline, Console, Layers/Root List, Settings). Panels can be docked, undocked, tabbed, resized, and rearranged — like Premiere Pro. Different workspaces (Explore, Teaching, Assessment) provide presets of panel layouts and tool visibility.

Key constraints:

The visualization engines (ComplexPlaneRenderer and RealGraphRenderer) remain the single truth for rendering; UI is purely a container and controller for inputs/commands.

Keep interactions deterministic and avoid visual-registry feedback loops (use origin stamps).

Must work well in browser (desktop primary; mobile progressive).

Build incrementally: MVP first, polish later.

2 — High-level UI structure

Top-level layout:

Top Menu Bar (File, Edit, View, Workspace, Tools, Window, Help)

Toolbar / Transport Bar (under menu — quick controls: Zoom, Pan, Snap toggle, Mode select)

Workspaces area (central): flexible docking grid with panels -> the Premiere-style workspace.

Status Bar (bottom): current mode, pixel scale, cursor world coords, notifications.

Panels (each a dockable module):

Complex Plane (canvas)

Real Graph (canvas)

Equation / Polynomial Inspector (factored form, coefficients, degree)

Layers / Roots List (table of clusters; add/duplicate/remove; quick select)

Properties / Inspector (selected root properties, multiplicity editor)

Controls & Tools (Add root, Add pair, Snap settings, Mode toggle)

Preview / Animation Manager (show preview states / undo history)

Console / Log (errors, warnings, step traces)

Lessons / Scenes (for teacher workspace: save/load lesson snapshots)

File Browser (open/save workspace JSON; import/export polynomial data)

Plugins panel (future: factorization outputs, van-Hoeij adapter)

Panels can:

Dock to left/right/top/bottom or be tabbed

Float as a separate window (if user tears off)

Resize and collapse

Be pinned / auto-hidden

Be saved in workspace presets

3 — Menu design — Top Menu (recommended items)

File

New Workspace

Open Workspace...

Save Workspace

Save Workspace As...

Import Polynomial...

Export Polynomial...

Export Image...

Exit / Close

Edit

Undo / Redo

Duplicate Selection

Delete Selection

Preferences...

View

Toggle panels (list)

Reset layout to default

Zoom in / Zoom out / Fit to screen

Pixel scale setting

Workspace

Workspaces → [Explore (default), Teaching, Exam, Compact]

Save current layout as workspace...

Delete workspace

Tools

Snap Settings

AxisSnap Toggle

Recompute Polynomial Now

Run Factorization (van-Hoeij) — (non blocking)

Performance Settings

Window

Arrange → Tile / Cascade / Float All

Bring all to front

Help

Tour (guided)

Keyboard Shortcuts

About

4 — Workspace settings & presets

Each workspace contains:

Panel layout (positions, dock groups)

Visible panels and pinned/collapsed state

PixelScale & viewportOffset

Active tools / mode (Explore, Teaching)

PerformanceBudget / sampling density

Storage:

Local: localStorage slot fv_workspace_<name> (JSON)

Exportable: user can Export Workspace to JSON file (download)

Optional cloud sync: later support via user account

Workspace JSON schema (minimal):

{
  "version": "1.0",
  "name": "Teaching",
  "createdAt": "...",
  "viewport": { "pixelScale": 50, "viewportOffset": { "x": 400, "y": 300 } },
  "panels": [
    { "id":"complex","dock":"left","size":[600,400],"pinned":true,"state":{} },
    { "id":"real","dock":"right","size":[600,400],"pinned":true,"state":{} },
    { "id":"inspector","dock":"bottom","size":[1200,200],"pinned":false }
  ],
  "settings": {
    "AxisSnap": true,
    "performanceBudgetMs": 100
  }
}

5 — Panel behaviors & responsibilities

Complex Plane Panel

Renders ComplexPlaneRenderer into its canvas.

Listens to controller callbacks to show preview/hover.

Emits commands when user interacts (e.g., add root at cursor): controller.addClusterFromUI(...) (with origin: 'ui').

Real Graph Panel

Renders RealGraphRenderer.

Has controls for range, sampling resolution, derivative overlays.

Recomputes sampling only when signalled (avoid continuous recompute).

Equation / Polynomial Inspector

Textual display of polynomial and factorization.

Edit coefficients (with validation).

Save applies edits to registry via registry.beginTransaction() ... commitTransaction(origin:'ui').

Layers / Roots List

Interactive list with drag reorder (affects z-order or grouping?).

Click selects cluster; double-click edits.

Inspector / Properties

For selected cluster: real/imag, multiplicity, color, locked flag.

Actions: Peel/PairLift commands (invoke controller).

Controls & Tools

Buttons: Add Real, Add Complex Pair, Clear, Snap Toggle, Mode select.

Each button uses registry or controller API with origin stamp.

Console

Receives onError callback, shows error messages from controller/ops.

Lessons / Scenes

Save snapshot (clusters + workspace). Useful for teacher workflows.

6 — Interaction model & event flow

Principles:

Single source of truth: ClusterRegistry owns data. GestureController owns viewport & drag state. Viz panels listen (subscribe) to registry/controller events and render.

Explicit commands: UI actions must call specific APIs (e.g., registry.addCluster(...), controller.beginDrag(...)) and set origin metadata to avoid feedback loops.

Transaction semantics: Bulk edits use registry.beginTransaction() and commitTransaction(origin) so viz recomputes at commit only.

Flow examples:

User clicks “Add Real Rot”: UI calls registry.addCluster(cluster, { origin: 'ui' }) → registry notifies subscribers (viz) with change; viz schedules an update; if inside transaction, wait for commit.

User drags CPC: GestureController handles drag lifecycle; on dragEnd the controller commits the operation and calls registry.notify({type:'commit',origin:'controller'}) → viz recomputes polynomial.

UI edits coefficient in Inspector: inspector calls registry.beginTransaction(), performs setCluster calls, then registry.commitTransaction(origin:'ui').

7 — State management & data flow (implementation suggestion)

Frontend stack: React + Tailwind CSS + TypeScript (recommended)
Why: predictable components, context easily manages global state, Tailwind for fast consistent styling.

Global contexts:

RegistryContext — provides registry instance and subscribe API.

ControllerContext — provides controller.

WorkspaceContext — stores current layout, workspace config, save/load helpers.

State store:

Keep registry & controller as authoritative JS objects (not in Redux).

UI state (panel open/closed, selected tool, temporary UI booleans) stored in React state or a small store (e.g., Zustand) for easy local updates.

Docking/dynamic layout:

Use a lightweight docking library to handle drag/dock/float/tab behavior:

Options: GoldenLayout, PhosphorJS (Lumino), React-Grid-Layout + custom tabbing, or floating-ui + custom layout.

Recommendation MVP: GoldenLayout (mature, supports React components, panels, tabs, undocking). If licensing or weight concern, consider React-Grid-Layout combined with a small tabbing layer.

Rendering:

Panels host canvases and must manage HiDPI (css pixel transform).

Viz canvases should resize on panel resize events; use ResizeObserver to trigger visualizationEngine.resize().

Integration APIs (examples):

visualizationEngine.updateFromRegistry(change)

visualizationEngine.requestFullRecompute({ reason, origin })

controller.setCallback(name, fn) — UI subscribes to drag/preview events.

8 — Accessibility & internationalization

Keyboard navigation — shortcuts for main actions (list below).

ARIA labels on menu items and controls.

Theme support (light/dark).

Texts externalized for i18n in future.

Sample keyboard shortcuts (MVP):

Ctrl/Cmd+Z — Undo

Ctrl/Cmd+Shift+Z — Redo

Space — Pan tool toggle (momentary)

V — Select tool (default)

P — Add Real Root

Shift+P — Add Complex Pair

Ctrl/Cmd+S — Save Workspace

F — Fit viewport

9 — Persistence, export & lessons

Workspaces & Lessons export as JSON.

Polynomial export: coefficients / factored form as JSON and optionally as LaTeX string.

Lesson package format:

{
  "metadata": { "title": "Roots & Behavior", "author":"", "version":1 },
  "workspace": { ... },
  "clusters": [ ... ],
  "notes": [ ... ]
}


Teacher features: read-only mode for exams (lock editing).

10 — Performance considerations

Heavy recompute (polynomial sampling, factorization) must be coalesced and throttled.

performanceBudget param in VisualizationEngine (already present) should control how many ms per frame for recompute.

Debounce UI changes (slider drags) before kick off recompute.

Use requestAnimationFrame for redraws.

Use off-main-thread WebWorker for expensive math (polynomial factorization / van-Hoeij) to avoid UI jank.

11 — Testing & acceptance criteria (for UI)

MVP acceptance tests

Layout & docking:

Drag a panel to undock → it becomes floating.

Re-dock → layout preserved.

Save workspace → reload workspace reflects layout and visible panels.

Registry synchronization:

Click “Add Real Root” → Complex and Real panels update without dragging.

Edit coefficient in inspector → Real graph updates on commit.

Drag lifecycle:

Drag CPC near axis → glow only during drag; convert on release; polynomial updates only on commit.

Performance:

For default scene (≤10 clusters) redraws remain responsive; no blocking UI while recompute runs (web worker for heavy tasks is acceptable).

Edge tests

Rapid multiple registry changes coalesced into one recompute.

Undo/redo restoring previous workspace and cluster state.

Floating window resize triggers canvas resize properly.

12 — Implementation roadmap (concrete next steps you can assign to GPT-5-High)

MVP (priority)

Create React skeleton app inside src/ui/ with Tailwind.

Wire Top Menu & Toolbar (no heavy logic).

Integrate GoldenLayout (or chosen docking lib) and create stubs for panels.

Implement ComplexPlane and RealGraph panels that mount existing VisualizationEngine canvases and call visualizationEngine.resize() on panel resize.

Implement Registry subscription logic (if not present), and wire VisualizationEngine to update on registry changes.

Implement Save/Load workspace local JSON.

Add basic keyboard shortcuts & status bar.

Manual acceptance testing.

Phase 2 (follow-ups)

Inspector editing with transactional registry edits.

Lessons panel + export/import.

Plugin API and WebWorker factorization adapter.

13 — Suggested repo structure for UI code (where to store files)
src/
  ui/
    index.tsx            # app bootstrap (React)
    App.tsx
    styles/
      tailwind.css
    components/
      TopMenu/
        TopMenu.tsx
      Toolbar/
      StatusBar/
      DockLayout/
        DockManager.tsx  # GoldenLayout wrapper
      panels/
        ComplexPlanePanel.tsx
        RealGraphPanel.tsx
        InspectorPanel.tsx
        LayersPanel.tsx
        ControlsPanel.tsx
        LessonsPanel.tsx
    contexts/
      RegistryContext.tsx
      ControllerContext.tsx
      WorkspaceContext.tsx
    hooks/
      useResizeObserver.ts
      useKeyboardShortcuts.ts
    services/
      workspaceStore.ts   # load/save workspace JSON
      vizAdapter.ts       # small glue between viz engine and React panels
    workers/
      factorization.worker.ts

14 — UX microcopy & polish ideas

Mode badges top-left: “Explore mode”, “Teaching mode (locked)”.

Hover tooltips for tolerance thresholds and axis snap distance.

Simple guided tour to show how to dock/undock & save workspaces (onboarding).

15 — Final recommendations / design tradeoffs

Use a docking library for fast MVP. GoldenLayout is proven but heavier; alternative is to build a custom grid + tabs (more work).

Keep model/controller objects outside React state; React should drive UI only. That keeps your existing architecture intact.

Use transactions on registry for any multi-step UI changes to avoid excessive recompute.

Factorization offload to web worker and opt-in in UI (it’s expensive).

Start with desktop-first: the Premiere metaphor targets desktop users; mobile can be progressive later.

16 — Next actions I can take for you (pick any)

Produce the initial React/Tailwind skeleton for src/ui/ (files + minimal GoldenLayout integration + demo panels).

Produce a non-React implementation plan (vanilla JS) if you prefer to keep the codebase light.

Draft the full Top Menu + keyboard shortcut mapping as a JSON file for devs to implement.

Generate sample workspace JSON presets: Explore, Teaching, Compact.

Tell me which one you want me to do first and I’ll produce the code / files / patch that you can paste into VS Code.