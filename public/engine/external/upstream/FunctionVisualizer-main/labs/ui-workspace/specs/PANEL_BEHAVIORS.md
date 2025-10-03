# Panel Behaviors (Lab)

**Complex Plane**
- Draw dots for RC/CPC using controller.worldToScreen.
- Redraw on registry change (subscribe) and on panel resize.

**Real Graph**
- Draw placeholder until integrated with real sampling.
- Redraw on resize; recompute only when signalled (avoid continuous work).

**Inspector / Properties (future)**
- Edits use registry.beginTransaction() ... commitTransaction(origin:'ui').
- Validate fields; show inline errors.

**Console (future)**
- Listen to controller.onError and registry errors; append entries.

**General**
- Panels implement PanelLifecycle: mount, unmount, onResize(w,h).
- Heavy work is coalesced (transaction commit or explicit “recompute”).
