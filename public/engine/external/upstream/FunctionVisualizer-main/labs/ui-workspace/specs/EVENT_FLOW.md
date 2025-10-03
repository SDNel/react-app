# Event Flow (Lab)

**Add Real Root**
UI -> registry.addReal(x, 1, 'ui') -> registry notifies subscribers -> viz schedules redraw.

**Drag (outside lab scope; for reference)**
UI -> controller drag lifecycle (visual-only snap) -> onRelease -> controller commits changes into registry (origin: 'controller') -> viz recompute.

**Inspector Edit**
UI -> registry.beginTransaction()
... one or more updates (origin: 'ui')
-> registry.commitTransaction('ui') emits { type:'batch', changes:[...] } -> viz recompute once.

**Clear**
UI -> registry.clear('ui') -> redraw.
