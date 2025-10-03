/* FunctionVisualizer – Phase 4 Canvas Visualization Bundle
   Depends on Phase 1–3 globals from model-and-operations.js + gesture-controller.js:
   - RealCluster, ConjugatePairCluster, ClusterRegistry, ClusterOperations
   - AxisSnap, Tolerances
   - GestureController API (setCallback, setPixelScale, setViewportOffset,
     screenToWorld, worldToScreen)
   Derived from our proper integration test and v7 plan. 
*/
(function() {
  // -------------------------- utils.js --------------------------
  function setupCanvas(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: canvas.width / dpr, height: canvas.height / dpr };
    canvas.width  = Math.round(rect.width  * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels
    return ctx;
  }
  function getCanvasCSSSize(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    return { width: canvas.width / dpr, height: canvas.height / dpr };
  }

  // ---------------- PolynomialCalculator.js ---------------------
  class PolynomialCalculator {
    constructor(registry, controller) {
      this.registry   = registry;
      this.controller = controller;
      this.coefficients = [1];
      this.degree = 0;

      if (controller.setCallback) {
        controller.setCallback('onDragEnd', (_, committed) => { if (committed) this.updateCoefficients(); });
      }
      this.updateCoefficients();
    }

    updateCoefficients() {
      const clusters = Array.from(this.registry.clusters.values());
      let coeffs = [1]; // ascending powers

      for (const c of clusters) {
        if (c.type === 'real') {
          for (let i = 0; i < c.multiplicity; i++) coeffs = this._mulLinear(coeffs, c.x);
        } else {
          const a = c.real, b = c.imag;              // (x - (a+bi))(x - (a-bi)) = x^2 - 2ax + (a^2+b^2)
          const q0 = a*a + b*b, q1 = -2*a;
          for (let i = 0; i < c.pairs; i++) coeffs = this._mulQuadratic(coeffs, 1, q1, q0);
        }
      }
      this.coefficients = coeffs;
      this.degree = coeffs.length - 1;
    }

    _mulLinear(coeffs, r) { // multiply by (x - r)
      const out = new Array(coeffs.length + 1).fill(0);
      for (let i = 0; i < coeffs.length; i++) {
        out[i]   += coeffs[i] * (-r);
        out[i+1] += coeffs[i];
      }
      return out;
    }
    _mulQuadratic(coeffs, q2, q1, q0) { // multiply by (x^2 + q1 x + q0)
      const out = new Array(coeffs.length + 2).fill(0);
      for (let i = 0; i < coeffs.length; i++) {
        out[i]   += coeffs[i] * q0;
        out[i+1] += coeffs[i] * q1;
        out[i+2] += coeffs[i] * q2;
      }
      return out;
    }

    evaluate(x) { // Horner
      let y = 0;
      for (let i = this.coefficients.length - 1; i >= 0; i--) y = y * x + this.coefficients[i];
      return y;
    }
  }

  // ----------------- AnimationManager.js -----------------------
  class AnimationManager {
    constructor() { this.active = new Map(); }
    update() {
      const now = performance.now();
      for (const [id, s] of this.active) {
        const t = (now - s.start) / s.duration;
        s.progress = Math.max(0, Math.min(1, t));
        if (s.progress >= 1) this.active.delete(id);
      }
    }
    getState(id) { return this.active.get(id) || null; }
    // optional: startMove(id, from, to, ms)
    startMove(id, from, to, duration = 180) {
      this.active.set(id, { type:'move', start: performance.now(), duration, animation: {from, to}, progress: 0 });
    }
    interpolatePosition(anim, p) {
      const { from, to } = anim;
      return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p };
    }
  }

  // --------------- ComplexPlaneRenderer.js ---------------------
  class ComplexPlaneRenderer {
    constructor(canvas, controller, options = {}) {
      this.canvas = canvas;
      this.ctx = setupCanvas(canvas);
      this.controller = controller;
      this.overlapThreshold = options.overlapThreshold || 20;
      this.baseStarRadius   = options.overlapStarRadius || 15;
      this.axisGlowActive = false;

      this.colors = {
        real:{ single:'#2196F3', multiple:'#1565C0', highlight:'#64B5F6' },
        conjugate:{ positive:'#9C27B0', negative:'#9C27B0', connection:'#CE93D8', highlight:'#BA68C8' }
      };
      this.visualOffsets = new Map();
    }

    setAxisGlowActive(flag) { this.axisGlowActive = !!flag; }

    render(registry, animator) {
      const css = getCanvasCSSSize(this.canvas);
      this.ctx.clearRect(0,0,css.width,css.height);

      if (this.axisGlowActive) this._renderAxisGlow();

      const elems = this._extractElements(registry);
      this._resolveOverlaps(elems);

      const clusters = Array.from(registry.clusters.values());
      const sorted = this._sortByZ(clusters);

      for (const c of sorted) {
        const state = animator.getState(c.id);
        if (c.type === 'real') this._renderReal(c, state, animator);
        else this._renderCPC(c, state, animator);
      }
      this.visualOffsets.clear();
    }

    _extractElements(registry) {
      const out = [];
      for (const c of registry.clusters.values()) {
        if (c.type === 'real') {
          const p = this.controller.worldToScreen(c.x, 0);
          out.push({ clusterId:c.id, x:p.x, y:p.y, radius:this._radius(c), part:'single' });
        } else {
          const up = this.controller.worldToScreen(c.real,  c.imag);
          const lo = this.controller.worldToScreen(c.real, -c.imag);
          const r  = this._radius(c);
          out.push({ clusterId:c.id, x:up.x, y:up.y, radius:r, part:'upper' });
          out.push({ clusterId:c.id, x:lo.x, y:lo.y, radius:r, part:'lower' });
        }
      }
      return out;
    }

    _resolveOverlaps(elems) {
      const thr = Math.max(12, this.overlapThreshold);
      const groups = [], seen = new Set();
      for (const e of elems) {
        if (seen.has(e)) continue;
        const group = []; const q = [e]; seen.add(e);
        while (q.length) {
          const cur = q.shift(); group.push(cur);
          for (const o of elems) {
            if (seen.has(o)) continue;
            const d = Math.hypot(o.x - cur.x, o.y - cur.y);
            const minSep = thr + cur.radius + o.radius;
            if (d < minSep) { seen.add(o); q.push(o); }
          }
        }
        if (group.length > 1) groups.push(group);
      }
      for (const g of groups) {
        const cx = g.reduce((s, e) => s+e.x, 0) / g.length;
        const cy = g.reduce((s, e) => s+e.y, 0) / g.length;
        g.sort((a,b) => a.clusterId.localeCompare(b.clusterId) || a.part.localeCompare(b.part));
        const R = Math.max(this.baseStarRadius, 10 + g.length*4);
        g.forEach((e,i) => {
          const ang = (2*Math.PI*i)/g.length;
          const tx = cx + R*Math.cos(ang), ty = cy + R*Math.sin(ang);
          const key = `${e.clusterId}_${e.part}`;
          this.visualOffsets.set(key, { dx: tx - e.x, dy: ty - e.y });
        });
      }
    }

    _renderReal(c, state, animator) {
      const pos = this.controller.worldToScreen(c.x, 0);
      const off = this.visualOffsets.get(`${c.id}_single`) || {dx:0,dy:0};
      let finalPos = { x: pos.x + off.dx, y: pos.y + off.dy };
      if (state && state.type === 'move' && state.animation && animator) {
        const a = animator.interpolatePosition(state.animation, state.progress);
        finalPos = { x: a.x + off.dx, y: a.y + off.dy };
      }
      const r = this._radius(c);
      this.ctx.save();
      if (off.dx || off.dy) { this._connector(pos, finalPos); }
      this.ctx.beginPath(); this.ctx.arc(finalPos.x, finalPos.y, r, 0, Math.PI*2);
      this.ctx.fillStyle = c.multiplicity > 1 ? this.colors.real.multiple : this.colors.real.single;
      this.ctx.fill();
      if (c.multiplicity > 1) this._label(finalPos, `×${c.multiplicity}`);
      this.ctx.restore();
    }

    _renderCPC(c, state, animator) {
      const uTrue = this.controller.worldToScreen(c.real,  c.imag);
      const lTrue = this.controller.worldToScreen(c.real, -c.imag);
      const uOff  = this.visualOffsets.get(`${c.id}_upper`) || {dx:0,dy:0};
      const lOff  = this.visualOffsets.get(`${c.id}_lower`) || {dx:0,dy:0};
      const up = { x: uTrue.x + uOff.dx, y: uTrue.y + uOff.dy };
      const lo = { x: lTrue.x + lOff.dx, y: lTrue.y + lOff.dy };
      const r  = this._radius(c);

      this.ctx.save();
      if (uOff.dx || uOff.dy) this._connector(uTrue, up);
      if (lOff.dx || lOff.dy) this._connector(lTrue, lo);

      this.ctx.strokeStyle = '#CE93D8'; this.ctx.lineWidth = 1;
      this.ctx.beginPath(); this.ctx.moveTo(up.x, up.y); this.ctx.lineTo(lo.x, lo.y); this.ctx.stroke();

      this.ctx.fillStyle = '#9C27B0';
      this.ctx.beginPath(); this.ctx.arc(up.x, up.y, r, 0, Math.PI*2); this.ctx.fill();
      this.ctx.beginPath(); this.ctx.arc(lo.x, lo.y, r, 0, Math.PI*2); this.ctx.fill();

      if (c.pairs > 1) this._label(up, `×${c.pairs}`);
      this.ctx.restore();
    }

    _radius(c) {
      const base = 6, inc = 3, max = 24;
      const mult = c.type === 'real' ? c.multiplicity : c.pairs;
      return Math.min(base + inc*(mult - 1), max);
    }
    _label(p, text) {
      this.ctx.font = "10px Menlo, Monaco, monospace";
      const m = this.ctx.measureText(text), pad = 4;
      this.ctx.fillStyle = 'rgba(255,255,255,.9)';
      this.ctx.fillRect(p.x + 8, p.y - 12, m.width + pad*2, 14);
      this.ctx.fillStyle = 'rgba(0,0,0,.87)';
      this.ctx.fillText(text, p.x + 8 + pad, p.y - 2);
    }
    _connector(from, to) {
      this.ctx.strokeStyle = 'rgba(0,0,0,.3)'; this.ctx.lineWidth = .5;
      this.ctx.beginPath(); this.ctx.moveTo(from.x, from.y); this.ctx.lineTo(to.x, to.y); this.ctx.stroke();
    }
    _sortByZ(arr) {
      return arr.sort((a,b) => {
        const ma = a.type==='real'?a.multiplicity:a.pairs*2;
        const mb = b.type==='real'?b.multiplicity:b.pairs*2;
        if (ma !== mb) return ma - mb;
        if (a.type !== b.type) return a.type==='real' ? -1 : 1;
        return String(a.id).localeCompare(String(b.id));
      });
    }
    _renderAxisGlow() {
      const y = this.controller.worldToScreen(0,0).y;
      const half = Math.max(AxisSnap.enter, 2); // AxisSnap from core (pixels). :contentReference[oaicite:7]{index=7}
      const css = getCanvasCSSSize(this.canvas);
      const g = this.ctx.createLinearGradient(0, y-half, 0, y+half);
      g.addColorStop(0,   'rgba(255,235,59,0)');
      g.addColorStop(.5,  'rgba(255,235,59,0.3)');
      g.addColorStop(1,   'rgba(255,235,59,0)');
      this.ctx.fillStyle = g;
      this.ctx.fillRect(0, y-half, css.width, half*2);
    }
  }

  // ----------------- RealGraphRenderer.js ----------------------
  class RealGraphRenderer {
    constructor(canvas, controller, options = {}) {
      this.canvas = canvas;
      this.ctx = setupCanvas(canvas);
      this.controller = controller;
      this.useCaching = options.adaptiveSamplingCache !== false;
      this.sampleCache = null;
      this.lastCoefficients = null;
      this.lastViewportKey = null;
    }

    render(registry, coefficients, animator) {
      const css = getCanvasCSSSize(this.canvas);
      this.ctx.clearRect(0,0,css.width,css.height);

      if (coefficients && coefficients.length) this._renderCurve(coefficients);
      this._renderRootIndicators(registry, animator);
    }

    _renderCurve(coeffs) {
      const css = getCanvasCSSSize(this.canvas);
      const vpKey = `${this.controller.pixelScale}_${this.controller.viewportOffset.x}_${this.controller.viewportOffset.y}`;
      const cfKey = coeffs.join(',');
      let pts;
      if (this.useCaching && this.sampleCache && this.lastCoefficients===cfKey && this.lastViewportKey===vpKey) {
        pts = this.sampleCache;
      } else {
        pts = this._adaptiveSample(coeffs, css.width);
        if (this.useCaching) { this.sampleCache=pts; this.lastCoefficients=cfKey; this.lastViewportKey=vpKey; }
      }

      this.ctx.strokeStyle = '#333'; this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      let first = true;
      for (const p of pts) {
        const s = this.controller.worldToScreen(p.x, p.y);
        if (first) { this.ctx.moveTo(s.x, s.y); first=false; } else { this.ctx.lineTo(s.x, s.y); }
      }
      this.ctx.stroke();
    }

    _adaptiveSample(coeffs, cssWidth) {
      const evalAt = (x) => { let y=0; for (let i=coeffs.length-1;i>=0;i--) y = y*x + coeffs[i]; return y; };
      const left  = this.controller.screenToWorld(0,0).x;
      const right = this.controller.screenToWorld(cssWidth,0).x;
      const n0 = Math.min(200, Math.round(cssWidth/3));
      const maxDepth = 8, tol = 2;
      const pts = [];
      const pushSeg = (x1,y1,x2,y2,depth) => {
        if (depth>maxDepth) { pts.push({x:x2,y:y2}); return; }
        const xm=(x1+x2)/2, ym=evalAt(xm);
        const A=this.controller.worldToScreen(x1,y1),
              B=this.controller.worldToScreen(x2,y2),
              M=this.controller.worldToScreen(xm,ym);
        const dist = this._pointToLine(M,A,B);
        if (dist>tol) { pushSeg(x1,y1,xm,ym,depth+1); pushSeg(xm,ym,x2,y2,depth+1); }
        else { pts.push({x:x2,y:y2}); }
      };
      const x0 = left, y0 = evalAt(x0); pts.push({x:x0,y:y0});
      const dx = (right-left)/n0;
      for (let i=1;i<=n0;i++) {
        const x=left+i*dx, y=evalAt(x), xp=left+(i-1)*dx, yp=pts[pts.length-1].y;
        pushSeg(xp, yp, x, y, 0);
      }
      return pts;
    }

    _pointToLine(p,a,b) {
      const A=p.x-a.x, B=p.y-a.y, C=b.x-a.x, D=b.y-a.y;
      const dot = A*C + B*D, len = C*C + D*D;
      if (!len) return Math.hypot(A,B);
      let t = dot/len; t = Math.max(0, Math.min(1, t));
      const xx = a.x + t*C, yy = a.y + t*D;
      return Math.hypot(p.x-xx, p.y-yy);
    }

    _renderRootIndicators(registry, animator) {
      const css = getCanvasCSSSize(this.canvas);
      for (const c of registry.clusters.values()) {
        if (c.type !== 'real') continue;
        const state = animator.getState(c.id);
        const pos = this.controller.worldToScreen(c.x, 0);
        let finalPos = pos;
        if (state && state.type==='move' && state.animation) finalPos = animator.interpolatePosition(state.animation, state.progress);
        this.ctx.strokeStyle='rgba(33,150,243,.3)';
        this.ctx.beginPath(); this.ctx.moveTo(finalPos.x,0); this.ctx.lineTo(finalPos.x, css.height); this.ctx.stroke();
        this.ctx.fillStyle='#2196F3'; this.ctx.beginPath(); this.ctx.arc(finalPos.x, finalPos.y, 4, 0, Math.PI*2); this.ctx.fill();
        if (c.multiplicity>1) this._label(finalPos, `×${c.multiplicity}`);
      }
    }
    _label(p, text) {
      this.ctx.font="10px Menlo, Monaco, monospace";
      const m=this.ctx.measureText(text), pad=4;
      this.ctx.fillStyle='rgba(255,255,255,.9)';
      this.ctx.fillRect(p.x+8, p.y-12, m.width+pad*2, 14);
      this.ctx.fillStyle='rgba(0,0,0,.87)';
      this.ctx.fillText(text, p.x+8+pad, p.y-2);
    }
  }

  // -------------------- EventManager.js ------------------------
  class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
      this.controller = controller;
      this.complexCanvas = complexCanvas;
      this.realCanvas = realCanvas;
      this.isDragging = false;
      this.prevPinch = null;

      this._mouse(complexCanvas);
      this._touch(complexCanvas);
      this._keys();
    }

    _mouse(canvas) {
      canvas.addEventListener('mousedown', (e) => {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        this.controller.handleMouseDown(x, y, e.shiftKey);
        this.isDragging = true;
      });
      canvas.addEventListener('mousemove', (e) => {
        if (!this.isDragging) return;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        this.controller.handleMouseMove(x, y);
      });
      canvas.addEventListener('mouseup', (e) => {
        if (!this.isDragging) return;
        this.controller.handleMouseUp();
        this.isDragging = false;
      });

      canvas.addEventListener('wheel', (e) => {
        if (this.isDragging) return;
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        const world = this.controller.screenToWorld(sx, sy);
        const old = this.controller.pixelScale;
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        const next = Math.max(1e-6, Math.min(1e6, old * factor));
        const before = this.controller.worldToScreen(world.x, world.y);
        this.controller.setPixelScale(next);
        const after  = this.controller.worldToScreen(world.x, world.y);
        const dx = before.x - after.x, dy = before.y - after.y;
        this.controller.setViewportOffset(this.controller.viewportOffset.x + dx, this.controller.viewportOffset.y + dy);
      }, { passive:false });
    }

    _touch(canvas) {
      canvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (e.touches.length === 1) {
          const t = e.touches[0], r = canvas.getBoundingClientRect();
          this.controller.handleMouseDown(t.clientX - r.left, t.clientY - r.top, false);
          this.isDragging = true; this.prevPinch = null;
        } else if (e.touches.length === 2) {
          this.prevPinch = this._dist(e.touches[0], e.touches[1]);
        }
      }, { passive:false });

      canvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (e.touches.length === 1 && this.isDragging) {
          const t = e.touches[0], r = canvas.getBoundingClientRect();
          this.controller.handleMouseMove(t.clientX - r.left, t.clientY - r.top);
        } else if (e.touches.length === 2) {
          const d = this._dist(e.touches[0], e.touches[1]);
          if (!this.prevPinch) { this.prevPinch = d; return; }
          const scaleFactor = d / this.prevPinch;
          this.prevPinch = d;

          const centerX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          const centerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          const r = canvas.getBoundingClientRect();
          const sx = centerX - r.left, sy = centerY - r.top;
          const world = this.controller.screenToWorld(sx, sy);

          const old = this.controller.pixelScale;
          const next = Math.max(1e-6, Math.min(1e6, old * scaleFactor));
          const before = this.controller.worldToScreen(world.x, world.y);
          this.controller.setPixelScale(next);
          const after  = this.controller.worldToScreen(world.x, world.y);
          const dx = before.x - after.x, dy = before.y - after.y;
          this.controller.setViewportOffset(this.controller.viewportOffset.x + dx, this.controller.viewportOffset.y + dy);
        } else {
          this.prevPinch = null;
        }
      }, { passive:false });

      const end = () => { if (this.isDragging) this.controller.handleMouseUp(); this.isDragging=false; this.prevPinch=null; };
      canvas.addEventListener('touchend', end, { passive:false });
      canvas.addEventListener('touchcancel', end, { passive:false });
    }

    _keys() {
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (this.visualizationEngine) this.visualizationEngine.handleUndo();
        }
      });
    }
    _dist(a,b){ return Math.hypot(b.clientX-a.clientX, b.clientY-a.clientY); }
    setVisualizationEngine(engine){ this.visualizationEngine = engine; }
  }

  // ----------------- VisualizationEngine.js --------------------
  class PerformanceMonitor {
    constructor(budget = 100) {
      this.budget = budget; this.times = []; this.max = 60;
    }
    record(ms) {
      this.times.push(ms); if (this.times.length > this.max) this.times.shift();
      if (ms > this.budget && this.times.length === this.max) {
        const avg = this.times.reduce((a,b)=>a+b,0)/this.times.length;
        console.warn(`Perf: ${ms.toFixed(1)}ms (avg ${avg.toFixed(1)}ms, budget ${this.budget}ms)`);
      }
    }
  }

  class VisualizationEngine {
    constructor(complexCanvas, realCanvas, controller, registry, options = {}) {
      this.controller = controller;
      this.registry   = registry;
      this.options    = { overlapThreshold:20, overlapStarRadius:15, performanceBudget:100, adaptiveSamplingCache:true, ...options };

      this.complex = new ComplexPlaneRenderer(complexCanvas, controller, this.options);
      this.real    = new RealGraphRenderer(realCanvas, controller, this.options);
      this.poly    = new PolynomialCalculator(registry, controller);

      this.animator = new AnimationManager();
      this.perf     = new PerformanceMonitor(this.options.performanceBudget);

      this.events = new EventManager(complexCanvas, realCanvas, controller);
      this.events.setVisualizationEngine(this);

      this._connectCallbacks();
      this._loop();
    }

    _loop() {
      const tick = () => {
        const t0 = performance.now();
        this.animator.update();
        this.complex.render(this.registry, this.animator);
        this.real.render(this.registry, this.poly.coefficients, this.animator);
        this.perf.record(performance.now() - t0);
        requestAnimationFrame(tick);
      };
      tick();
    }

    _connectCallbacks() {
      const c = this.controller;

      c.setCallback('onDragStart',   (state) => { /* future visual feedback */ });
      c.setCallback('onDragUpdate',  (state) => { /* future visual feedback */ });
      c.setCallback('onDragEnd',     (state, committed) => { if (committed) this.poly.updateCoefficients(); });
      c.setCallback('onModeChange',  (mode) => { this._mode = mode; });
      c.setCallback('onPreviewUpdate', (preview) => { this._preview = preview; });
      c.setCallback('onMergeTargetChange', (cand) => { this._merge = cand; });
      c.setCallback('onAxisSnapChange', (near) => { this.complex.setAxisGlowActive(!!near); });
      c.setCallback('onError', (msg) => console.error('Visualization error:', msg));
    }

    handleUndo() {
      this.controller.undo();
      this.poly.updateCoefficients();
    }
  }

  // Expose bundle under a single namespace
  window.FunctionViz = { VisualizationEngine, PolynomialCalculator, ComplexPlaneRenderer, RealGraphRenderer, EventManager, AnimationManager, setupCanvas, getCanvasCSSSize };
})();
