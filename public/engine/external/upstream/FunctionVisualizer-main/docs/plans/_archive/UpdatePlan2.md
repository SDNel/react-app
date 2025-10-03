This is helpful readout from GPT‑5‑High. The high‑level picture you report matches the architecture we’ve stabilized in **FunctionVisualizer** (Phase 1–4). Two clarifications and one correction:

* ✅ **Accurate:** Single viewport authority lives in the controller; drag lifecycle and axis‑snap semantics are correct; canvas‑based viz is the runtime; polynomial recompute is done on commit (plus on Clear).
* ✅ **Accurate:** Our canvas renderers place CPC halves with `worldToScreen(a, ±b)` and we keep pixel‑space snap thresholds unscaled.
* ⚠️ **Correction:** The *old* “Keep Plotly” recommendation from the legacy reconstruction plan does **not** apply to FunctionVisualizer. Plotly code stays as **diagnostics/reference only**; production viz is canvas.&#x20;

Below are **small, surgical patches** to close the gaps you identified and to keep momentum:

---

## What you got right (and what’s still missing)

**Right now we have:**

* Stable **model/ops** + **gesture controller** (single source of viewport truth).
* Canvas **ComplexPlane** + **RealGraph** renderers, with preview/hover/axis glow.
* Polynomial recompute **on commit** and **on Clear** (demo wiring does this).

**What’s missing (P0 blockers):**

1. **Registry → viz notifications** for *non‑drag* mutations (add/remove/clear).
2. A consistent **commit‑hook** inside viz so recompute happens after valid drags without relying on ad‑hoc demo code.
3. Tiny **batching** so scripts that add multiple clusters don’t repaint N times.

The patches below implement exactly those, with minimal surface area and no API breaks.

---

## PR‑01: Add a tiny observer to the active `ClusterRegistry`

File: `src/core/gesture-controller.js` (where `ClusterRegistry` is defined in the mixed bundle)

> Adds `subscribe/unsubscribe`, `beginBatch/endBatch`, and emits `change` on `add/remove/clear`. No other behavior changes.

```diff
*** a/src/core/gesture-controller.js
--- b/src/core/gesture-controller.js
@@
 class ClusterRegistry {
     constructor() {
         this.clusters = new Map();
         this.nextId = 1;
+        // Lightweight observer
+        this._listeners = new Set();
+        this._batchDepth = 0;
+        this._pending = null;
     }
 
+    // ---- Observer API (minimal) ----
+    subscribe(fn) {
+        if (typeof fn === 'function') this._listeners.add(fn);
+        return () => this._listeners.delete(fn);
+    }
+    unsubscribe(fn) { this._listeners.delete(fn); }
+    beginBatch() { this._batchDepth++; }
+    endBatch(reason = 'bulk') {
+        if (this._batchDepth > 0) this._batchDepth--;
+        if (this._batchDepth === 0 && this._pending) {
+            this._notify(this._pending);
+            this._pending = null;
+        }
+    }
+    _notify(evt) {
+        if (this._batchDepth > 0) { this._pending = evt; return; }
+        for (const fn of this._listeners) {
+            try { fn(evt); } catch (e) { /* non-fatal */ }
+        }
+    }
+    _emitChange(reason, payload = {}) {
+        this._notify({ type: 'change', reason, payload, ts: Date.now() });
+    }
+
     addCluster(cluster) {
         if (!cluster.id) {
             cluster.id = `cluster_${this.nextId++}`;
         }
         this.clusters.set(cluster.id, cluster);
-        return cluster;
+        this._emitChange('add', { id: cluster.id });
+        return cluster;
     }
 
     removeCluster(clusterId) {
-        return this.clusters.delete(clusterId);
+        const existed = this.clusters.delete(clusterId);
+        if (existed) this._emitChange('remove', { id: clusterId });
+        return existed;
     }
 
     clear() {
         this.clusters.clear();
         this.nextId = 1;
+        this._emitChange('clear');
     }
```

**Why this way?**

* Keeps **one registry** (no parallel “enhanced” type).
* Batching avoids notification storms during scripted changes.
* Mirrors the good parts of *EnhancedClusterRegistry* without importing it.

---

## PR‑02: Subscribe in viz and repaint safely; recompute only on “clear/bulk”

File: `src/viz/viz-bundle.js`

> VisualizationEngine (or your top‑level viz object) should subscribe once to the registry and repaint. Heavy recompute stays off the hot path; only “clear” or batched changes do an automatic coefficient rebuild. (Drags still commit via PR‑03 below.)

```diff
*** a/src/viz/viz-bundle.js
--- b/src/viz/viz-bundle.js
@@
 export class VisualizationEngine {
   constructor(complexCanvas, realCanvas, controller, registry, opts = {}) {
     this.complex = new ComplexPlaneRenderer(complexCanvas, controller);
     this.real    = new RealGraphRenderer(realCanvas, controller);
     this.controller = controller;
     this.registry   = registry;
     this.opts = { performanceBudget: 100, ...opts };
 
+    // Repaint on any registry change outside the drag loop.
+    this._unsubscribe = this.registry.subscribe((evt) => {
+      // Always repaint visuals (cheap).
+      this.renderAll();
+      // Only trigger heavy math on clear/bulk; drag-commit handled in PR-03.
+      if (evt && (evt.reason === 'clear' || evt.reason === 'bulk')) {
+        if (this.poly && typeof this.poly.updateCoefficients === 'function') {
+          this.poly.updateCoefficients();
+        }
+      }
+    });
+
     // Existing init…
     this.renderAll();
   }
 
+  destroy() {
+    if (this._unsubscribe) { this._unsubscribe(); this._unsubscribe = null; }
+    // … any other cleanup …
+  }
+
   renderAll() {
     this.complex.render(this.registry);
     this.real.render(this.registry);
   }
 }
```

**Why this way?**

* Keeps drag smooth (no solver in paint loop).
* Ensures “Add / Remove / Clear” immediately reflect in both panes.
* Leaves commit semantics to the controller callback (next patch).

---

## PR‑03: Hook controller’s `onDragEnd` inside viz for commit‑time recompute

File: `src/viz/viz-bundle.js` (in the same constructor as above)

> This guarantees that **every successful drag commit** kicks a recompute and a repaint—without relying on demo wiring.

```diff
*** a/src/viz/viz-bundle.js
--- b/src/viz/viz-bundle.js
@@
   constructor(complexCanvas, realCanvas, controller, registry, opts = {}) {
@@
+    // Commit-time recompute: heavy math after a valid drag
+    this.controller.setCallback('onDragEnd', (_dragState, shouldCommit) => {
+      if (shouldCommit && this.poly && typeof this.poly.updateCoefficients === 'function') {
+        this.poly.updateCoefficients();
+        this.renderAll();
+      } else {
+        // Even if not committed, visuals may have to snap back
+        this.renderAll();
+      }
+    });
   }
```

**Why this way?**

* Centralizes post‑drag work in the viz runtime; demos don’t need to remember this hookup.
* Preserves the architectural rule: **heavy math on commit only**.

---

## Optional (later): Tiny transaction helper for scripts

If you have a button that adds several clusters at once:

```js
registry.beginBatch();
try {
  // many registry.addCluster(...)
} finally {
  registry.endBatch('bulk');
}
```

This will trigger **one** repaint and at most **one** recompute (via PR‑02).

---

## Smoke tests (after the three patches)

1. **Non‑drag changes repaint:**
   Click *Add Real*, *Add Complex*, *Clear* → both panels update immediately; console remains quiet; no errors.

2. **Commit‑time recompute only:**
   Drag a CPC near the axis: axis glow while dragging; **no** coefficient recompute; on mouseup within `AxisSnap.enter`, CPC→RC and the polynomial/equation update.

3. **Batching works:**
   Wrap 20 adds between `beginBatch/endBatch`; see one repaint at the end; performance remains smooth.

---

## About the old “keep Plotly” plan

The earlier reconstruction document recommended **keeping Plotly** and building a custom overlay system around it. That was a reasonable interim path for the *polynomial‑pro* codebase, but in **FunctionVisualizer** we’ve standardized on **pure canvas** for performance control, predictable event handling, and fewer moving parts. Plotly files stay in `external/` (or `viz/adapters/plotly-diagnostics/`) as **reference only** and must not be loaded by the demo or production runtime.&#x20;

---


If you apply the three diffs above, you’ll unblock the “viz doesn’t update on non‑drag changes” issue, keep commit semantics crisp, and avoid any architectural churn.
