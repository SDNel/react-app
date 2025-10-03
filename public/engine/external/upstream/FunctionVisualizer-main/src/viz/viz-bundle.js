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
      this.hoveredClusterId = null;
      this.showMergeHints = options.showMergeHints !== false; // default true
      this.showModeBadges = options.showModeBadges !== false; // default true
      this.showAxes = options.showAxes !== false; // default true
      this.showGrid = options.showGrid !== false; // default true
      this.showCursorReadout = options.showCursorReadout !== false; // default true
      this.showCrosshair = options.showCrosshair !== false; // default true
      this.showOverlapSeparation = !!options.showOverlapSeparation; // default off for stability when zooming

      this.colors = {
        real:{ single:'#2196F3', multiple:'#1565C0', highlight:'#64B5F6' },
        conjugate:{ positive:'#9C27B0', negative:'#9C27B0', connection:'#CE93D8', highlight:'#BA68C8' },
        feedback:{
          valid:'#4CAF50',
          ghost:'rgba(76,175,80,0.35)',
          invalid:'#F44336',
          mode:{ peel:'#2196F3', lift:'#9C27B0' }
        }
      };
      this.visualOffsets = new Map();
      this.selectedId = null;
    }

    setAxisGlowActive(flag) { this.axisGlowActive = !!flag; }

    setSelectedClusterId(id) { this.selectedId = id || null; }

    setHoveredClusterId(id) { this.hoveredClusterId = id || null; }

    render(registry, animator, preview = null, draggingId = null, mergeCandidate = null, mode = null, invalid = null, cursor = null) {
      const css = getCanvasCSSSize(this.canvas);
      this.ctx.clearRect(0,0,css.width,css.height);

      if (this.axisGlowActive) this._renderAxisGlow();

      // Axes and grid
      if (this.showGrid || this.showAxes) this._renderAxesAndGrid();

      const elems = this._extractElements(registry);
      if (this.showOverlapSeparation) {
        this._resolveOverlaps(elems);
      } else {
        this.visualOffsets.clear();
      }

      const clusters = Array.from(registry.clusters.values());
      const sorted = this._sortByZ(clusters);

      for (const c of sorted) {
        const state = animator.getState(c.id);
        const isDragging = draggingId && c.id === draggingId && preview;
        const activeInvalid = invalid && invalid.clusterId && invalid.clusterId === c.id ? invalid : null;
        const isSelected = this.selectedId && c.id === this.selectedId;
        if (c.type === 'real') this._renderReal(c, state, animator, isDragging, activeInvalid, isSelected);
        else this._renderCPC(c, state, animator, isDragging, activeInvalid, isSelected);
      }
      this.visualOffsets.clear();

      // Render preview overlay on top so the root appears to move with cursor
      if (preview) this._renderPreview(preview);

      // Render merge target highlight + landing ghost
      if (this.showMergeHints && mergeCandidate) this._renderMergeCandidate(mergeCandidate);

      // Render mode badge near preview when dragging
      if (this.showModeBadges && preview && mode) this._renderModeBadge(preview, mode);

      // Cursor readout (world x,y)
      if (this.showCursorReadout && cursor && typeof cursor.x === 'number' && typeof cursor.y === 'number') {
        this._renderCursorReadout(`x: ${this._n(cursor.x)}  y: ${this._n(cursor.y)}`);
      }

      // Crosshair (subtle)
      if (this.showCrosshair && cursor && typeof cursor.x === 'number') {
        this._renderCrosshair(cursor);
      }
    }

    _n(x) { const v = Math.abs(x) < 1e-10 ? 0 : x; return Number(v).toFixed(3).replace(/\.0+$/, '').replace(/(\.[1-9]*)0+$/, '$1'); }

    _niceStep(targetWorldPerTick) {
      // choose 1,2,5 * 10^n closest to target step
      const pow10 = Math.pow(10, Math.floor(Math.log10(targetWorldPerTick)));
      const candidates = [1,2,5].map(m=>m*pow10);
      let best = candidates[0], bestDiff = Math.abs(candidates[0]-targetWorldPerTick);
      for (const c of candidates) { const d=Math.abs(c-targetWorldPerTick); if (d<bestDiff) { best=c; bestDiff=d; } }
      // Also consider next decade if target is larger
      const next = 10*pow10; if (Math.abs(next-targetWorldPerTick) < bestDiff) best = next;
      return best;
    }

    _renderAxesAndGrid() {
      const ctx = this.ctx;
      const css = getCanvasCSSSize(this.canvas);
      // COMPLEX PANE transforms
      const left = this.controller.screenToWorld(0, 0).x;
      const right = this.controller.screenToWorld(css.width, 0).x;
      const topW = this.controller.screenToWorld(0, 0).y;
      const botW = this.controller.screenToWorld(0, css.height).y;
      const px = (this.controller.getPixelScale) ? this.controller.getPixelScale('complex') : this.controller.pixelScale;
      const targetPx = 80; // desired px spacing
      const step = this._niceStep(targetPx/px);

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;

      if (this.showGrid) {
        // vertical grid lines
        let x0 = Math.floor(left/step)*step;
        for (let x=x0; x<=right; x+=step) {
          const sx = Math.round(this.controller.worldToScreen(x,0).x) + 0.5;
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, css.height); ctx.stroke();
        }
        // horizontal grid lines
        let y0 = Math.floor(botW/step)*step;
        for (let y=y0; y<=topW; y+=step) {
          const sy = Math.round(this.controller.worldToScreen(0,y).y) + 0.5;
          ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(css.width, sy); ctx.stroke();
        }
      }

      if (this.showAxes) {
        // axes
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        // y=0
        const y0 = Math.round(this.controller.worldToScreen(0,0).y) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(css.width, y0); ctx.stroke();
        // x=0
        const x0px = Math.round(this.controller.worldToScreen(0,0).x) + 0.5;
        ctx.beginPath(); ctx.moveTo(x0px, 0); ctx.lineTo(x0px, css.height); ctx.stroke();

        // tick labels along axes
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = "10px Menlo, Monaco, monospace";
        // x ticks on y=0
        let xStart = Math.floor(left/step)*step;
        for (let x=xStart; x<=right; x+=step) {
          const sx = this.controller.worldToScreen(x,0).x; const label = this._n(x);
          ctx.fillText(label, sx+2, y0-2); // labels above axis
        }
        // y ticks on x=0
        let yStart = Math.floor(botW/step)*step;
        for (let y=yStart; y<=topW; y+=step) {
          const sy = this.controller.worldToScreen(0,y).y; const label = this._n(y);
          ctx.fillText(label, x0px+4, sy-2); // labels right of axis
        }

        // small tick marks on axes (avoid overlapping labels)
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        const tickLen = 6;
        // ticks along real axis (extend downward)
        for (let x=xStart; x<=right; x+=step) {
          const sx = Math.round(this.controller.worldToScreen(x,0).x)+0.5;
          ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0+tickLen); ctx.stroke();
        }
        // ticks along imaginary axis (extend left)
        for (let y=yStart; y<=topW; y+=step) {
          const sy = Math.round(this.controller.worldToScreen(0,y).y)+0.5;
          ctx.beginPath(); ctx.moveTo(x0px, sy); ctx.lineTo(x0px - tickLen, sy); ctx.stroke();
        }
      }
      ctx.restore();
    }

    _renderCursorReadout(text) {
      const ctx = this.ctx; const pad=6;
      ctx.save();
      ctx.font = "11px Menlo, Monaco, monospace";
      const w = ctx.measureText(text).width + pad*2; const h = 18;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(8, 8, w, h);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, 8+pad, 8+h-6);
      ctx.restore();
    }

    _renderCrosshair(cursor) {
      const ctx=this.ctx; const css=getCanvasCSSSize(this.canvas);
      const screen = this.controller.worldToScreen(cursor.x, cursor.y);
      const sx = Math.round(screen.x)+0.5;
      const sy = Math.round(screen.y)+0.5;
      ctx.save();
      // lines
      ctx.strokeStyle='rgba(255,255,255,0.15)'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, css.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(css.width, sy); ctx.stroke();

      // centered numeric readout near intersection
      const text = `x: ${this._n(cursor.x)}  y: ${this._n(cursor.y)}`;
      ctx.font = "11px Menlo, Monaco, monospace";
      const padX = 6, padY = 4;
      const w = ctx.measureText(text).width + padX*2;
      const h = 18;
      // Prefer above the crosshair; if too close to top, place below
      let px = sx - w/2;
      let py = sy - h - 6;
      if (py < 4) py = sy + 6; // flip below if near top
      // Clamp horizontally into view
      px = Math.max(4, Math.min(css.width - w - 4, px));

      // background + text
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(px, py, w, h);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, px + padX, py + h - padY - 2);
      ctx.restore();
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
      // Detect true visual overlaps (disks touching) with a small margin.
      // Using only radii keeps geometry stable when zooming out.
      const groups = [], seen = new Set();
      for (const e of elems) {
        if (seen.has(e)) continue;
        const group = []; const q = [e]; seen.add(e);
        while (q.length) {
          const cur = q.shift(); group.push(cur);
          for (const o of elems) {
            if (seen.has(o)) continue;
            // Keep CPC halves vertically aligned: do not treat the
            // two halves of the same CPC as overlapping with each other.
            if (o.clusterId === cur.clusterId &&
                ((o.part === 'upper' && cur.part === 'lower') ||
                 (o.part === 'lower' && cur.part === 'upper'))) {
              continue;
            }
            const d = Math.hypot(o.x - cur.x, o.y - cur.y);
            const minSep = cur.radius + o.radius + 4; // small safety margin
            if (d < minSep) { seen.add(o); q.push(o); }
          }
        }
        if (group.length > 1) groups.push(group);
      }
      for (const g of groups) {
        const cx = g.reduce((s, e) => s+e.x, 0) / g.length;
        const cy = g.reduce((s, e) => s+e.y, 0) / g.length;

        // Group visual elements by cluster so CPC halves move together
        const byCluster = new Map();
        for (const e of g) {
          if (!byCluster.has(e.clusterId)) byCluster.set(e.clusterId, []);
          byCluster.get(e.clusterId).push(e);
        }

        const units = Array.from(byCluster.keys()).sort();
        const R = Math.max(this.baseStarRadius, 10 + units.length*4);

        units.forEach((clusterId, i) => {
          const ang = (2*Math.PI*i)/units.length;
          // Use the first element for distance calc (all get same offset)
          const rep = byCluster.get(clusterId)[0];
          const tx = cx + R*Math.cos(ang), ty = cy + R*Math.sin(ang);
          const dx = tx - rep.x, dy = ty - rep.y;

          for (const e of byCluster.get(clusterId)) {
            const key = `${e.clusterId}_${e.part}`;
            this.visualOffsets.set(key, { dx, dy });
          }
        });
      }
    }

    _renderReal(c, state, animator, isDragging = false, invalid = null, isSelected = false) {
      const pos = this.controller.worldToScreen(c.x, 0);
      const off = this.visualOffsets.get(`${c.id}_single`) || {dx:0,dy:0};
      // optional shake when invalid
      let shake = 0;
      if (invalid) {
        const now = performance.now();
        const t = Math.min(1, (now - invalid.start) / invalid.duration);
        const amp = 3; // px
        shake = Math.sin(t * Math.PI * 6) * amp * (1 - t);
      }
      let finalPos = { x: pos.x + off.dx + shake, y: pos.y + off.dy };
      if (state && state.type === 'move' && state.animation && animator) {
        const a = animator.interpolatePosition(state.animation, state.progress);
        finalPos = { x: a.x + off.dx, y: a.y + off.dy };
      }
      const r = this._radius(c);
      this.ctx.save();
      if (off.dx || off.dy) { this._connector(pos, finalPos); }
      this.ctx.beginPath(); this.ctx.arc(finalPos.x, finalPos.y, r, 0, Math.PI*2);
      // Dim the original while dragging; highlight on hover
      if (isDragging) {
        this.ctx.globalAlpha = 0.25;
      }
      const hovered = this.hoveredClusterId && this.hoveredClusterId === c.id;
      this.ctx.fillStyle = hovered ? this.colors.real.highlight
                                   : (c.multiplicity > 1 ? this.colors.real.multiple : this.colors.real.single);
      this.ctx.fill();
      if (c.multiplicity > 1) this._label(finalPos, `×${c.multiplicity}`);

      // selection ring
      if (isSelected) {
        this.ctx.strokeStyle = '#FFEB3B';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(finalPos.x, finalPos.y, r + 4, 0, Math.PI*2);
        this.ctx.stroke();
      }

      // invalid red outline ring
      if (invalid) {
        this.ctx.strokeStyle = this.colors.feedback.invalid;
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(finalPos.x, finalPos.y, this._radius(c) + 6, 0, Math.PI*2);
        this.ctx.stroke();
      }
      this.ctx.restore();
    }

    _renderCPC(c, state, animator, isDragging = false, invalid = null, isSelected = false) {
      const uTrue = this.controller.worldToScreen(c.real,  c.imag);
      const lTrue = this.controller.worldToScreen(c.real, -c.imag);
      const uOff  = this.visualOffsets.get(`${c.id}_upper`) || {dx:0,dy:0};
      const lOff  = this.visualOffsets.get(`${c.id}_lower`) || {dx:0,dy:0};
      let shake = 0;
      if (invalid) {
        const now = performance.now();
        const t = Math.min(1, (now - invalid.start) / invalid.duration);
        const amp = 3; shake = Math.sin(t * Math.PI * 6) * amp * (1 - t);
      }
      const up = { x: uTrue.x + uOff.dx + shake, y: uTrue.y + uOff.dy };
      const lo = { x: lTrue.x + lOff.dx + shake, y: lTrue.y + lOff.dy };
      const r  = this._radius(c);

      this.ctx.save();
      if (uOff.dx || uOff.dy) this._connector(uTrue, up);
      if (lOff.dx || lOff.dy) this._connector(lTrue, lo);

      this.ctx.strokeStyle = '#CE93D8'; this.ctx.lineWidth = 1;
      this.ctx.beginPath(); this.ctx.moveTo(up.x, up.y); this.ctx.lineTo(lo.x, lo.y); this.ctx.stroke();
      if (isDragging) this.ctx.globalAlpha = 0.25;
      const hovered = this.hoveredClusterId && this.hoveredClusterId === c.id;
      this.ctx.fillStyle = hovered ? this.colors.conjugate.highlight : '#9C27B0';
      this.ctx.beginPath(); this.ctx.arc(up.x, up.y, r, 0, Math.PI*2); this.ctx.fill();
      this.ctx.beginPath(); this.ctx.arc(lo.x, lo.y, r, 0, Math.PI*2); this.ctx.fill();

      if (c.pairs > 1) this._label(up, `×${c.pairs}`);

      if (isSelected) {
        this.ctx.strokeStyle = '#FFEB3B'; this.ctx.lineWidth = 2;
        this.ctx.beginPath(); this.ctx.arc(up.x, up.y, r + 4, 0, Math.PI*2); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.arc(lo.x, lo.y, r + 4, 0, Math.PI*2); this.ctx.stroke();
      }

      // invalid red outline rings
      if (invalid) {
        this.ctx.strokeStyle = this.colors.feedback.invalid;
        this.ctx.lineWidth = 2;
        this.ctx.beginPath(); this.ctx.arc(up.x, up.y, this._radius(c) + 6, 0, Math.PI*2); this.ctx.stroke();
        this.ctx.beginPath(); this.ctx.arc(lo.x, lo.y, this._radius(c) + 6, 0, Math.PI*2); this.ctx.stroke();
      }
      this.ctx.restore();
    }

    _renderPreview(preview) {
      // Draw a bright overlay at the preview position (no overlap offsets)
      this.ctx.save();
      this.ctx.globalAlpha = 1.0;
      if (preview.type === 'real') {
        const p = this.controller.worldToScreen(preview.x, 0);
        const r = this._radius(preview);
        this.ctx.fillStyle = this.colors.real.highlight;
        this.ctx.beginPath(); this.ctx.arc(p.x, p.y, r, 0, Math.PI*2); this.ctx.fill();
      } else if (preview.type === 'conjugate') {
        const up = this.controller.worldToScreen(preview.real,  preview.imag);
        const lo = this.controller.worldToScreen(preview.real, -preview.imag);
        const r  = this._radius(preview);
        this.ctx.strokeStyle = this.colors.conjugate.connection; this.ctx.lineWidth = 1;
        this.ctx.beginPath(); this.ctx.moveTo(up.x, up.y); this.ctx.lineTo(lo.x, lo.y); this.ctx.stroke();
        this.ctx.fillStyle = this.colors.conjugate.highlight;
        this.ctx.beginPath(); this.ctx.arc(up.x, up.y, r, 0, Math.PI*2); this.ctx.fill();
        this.ctx.beginPath(); this.ctx.arc(lo.x, lo.y, r, 0, Math.PI*2); this.ctx.fill();
      }
      this.ctx.restore();
    }

    _renderMergeCandidate(candidate) {
      const ctx = this.ctx;
      const c = candidate.cluster;
      const landing = candidate.landingPos;

      ctx.save();
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.strokeStyle = this.colors.feedback.valid;

      // Highlight current target cluster
      if (c.type === 'real') {
        const pos = this.controller.worldToScreen(c.x, 0);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, this._radius(c) + 6, 0, Math.PI*2);
        ctx.stroke();
      } else {
        const up = this.controller.worldToScreen(c.real, c.imag);
        const lo = this.controller.worldToScreen(c.real, -c.imag);
        const r = this._radius(c) + 6;
        ctx.beginPath(); ctx.arc(up.x, up.y, r, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.arc(lo.x, lo.y, r, 0, Math.PI*2); ctx.stroke();
      }

      // Landing ghost at weighted mean position
      ctx.setLineDash([6,4]);
      ctx.strokeStyle = this.colors.feedback.valid;
      ctx.fillStyle = this.colors.feedback.ghost;

      if (c.type === 'real') {
        const p = this.controller.worldToScreen(landing.x, 0);
        const rr = Math.max(10, this._radius(c));
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI*2); ctx.stroke();
      } else {
        const upg = this.controller.worldToScreen(landing.x, Math.abs(landing.y));
        const log = this.controller.worldToScreen(landing.x, -Math.abs(landing.y));
        const rr = Math.max(10, this._radius(c));
        ctx.beginPath(); ctx.arc(upg.x, upg.y, rr, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.arc(log.x, log.y, rr, 0, Math.PI*2); ctx.stroke();
      }

      ctx.restore();
    }

    _renderModeBadge(preview, mode) {
      const ctx = this.ctx;
      let text = null, color = this.colors.feedback.mode.peel;
      if (mode === 'peel' || mode === 'PEEL') { text = 'Peeling root'; color = this.colors.feedback.mode.peel; }
      else if (mode === 'pair_lift' || mode === 'PAIR_LIFT') { text = 'Lifting pair (-2)'; color = this.colors.feedback.mode.lift; }
      else return; // no badge for regular

      // Anchor badge near preview position
      let anchor;
      if (preview.type === 'real') {
        anchor = this.controller.worldToScreen(preview.x, 0);
      } else {
        // Use upper half for badge anchor
        anchor = this.controller.worldToScreen(preview.real, Math.abs(preview.imag));
      }

      const x = anchor.x + 14, y = anchor.y - 18;
      ctx.save();
      ctx.font = "11px Menlo, Monaco, monospace";
      const padX = 6, padY = 4;
      const w = ctx.measureText(text).width + padX * 2;
      const h = 18;
      // Background
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      // Rounded rect
      const r = 4;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Text
      ctx.fillStyle = '#fff';
      ctx.fillText(text, x + padX, y + h - padY - 2);
      ctx.restore();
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
      this.previewStyle = { stroke: '#FFEB3B', alpha: 0.85, dash: [4,3] };
      this.graphLockedMode = (options && options.graphLockedMode) || 'a';
    }

    render(registry, coefficients, animator, preview = null, cursor = null, previewCoeffs = null) {
      const css = getCanvasCSSSize(this.canvas);
      this.ctx.clearRect(0,0,css.width,css.height);
      if (this.showGrid || this.showAxes) this._renderAxesAndGrid();
      if (coefficients && coefficients.length) {
        this.ctx.save();
        this.ctx.strokeStyle = 'rgba(190,190,190,0.95)';
        this.ctx.lineWidth = 2.2;
        this._renderCurve(coefficients);
        this.ctx.restore();
      }
      if (previewCoeffs && previewCoeffs.length) {
        this.ctx.save();
        this.ctx.globalAlpha = this.previewStyle.alpha;
        this.ctx.setLineDash(this.previewStyle.dash);
        this.ctx.strokeStyle = this.previewStyle.stroke;
        this._renderCurve(previewCoeffs);
        this.ctx.restore();
      }
      this._renderRootIndicators(registry, animator);
      this._renderCurveAffordances(registry, coefficients, previewCoeffs);
      this._renderHandles(registry);
      if (preview && preview.type === 'real') this._renderPreviewRoot(preview);
      if (this.showCursorReadout && cursor && coefficients && coefficients.length) {
        let y=0; const x=cursor.x; for (let i=coefficients.length-1;i>=0;i--) y = y*x + coefficients[i];
        this._renderCursorReadout(`x: ${this._n(x)}  P(x): ${this._n(y)}`);
      }
    }

    _renderCurve(coeffs) {
      const css = getCanvasCSSSize(this.canvas);
      const vo = this.controller.getViewportOffset('real');
      const vpKey = `${this.controller.getPixelScale('real')}_${vo.x}_${vo.y}`;
      const cfKey = coeffs.join(',');
      let pts;
      if (this.useCaching && this.sampleCache && this.lastCoefficients===cfKey && this.lastViewportKey===vpKey) {
        pts = this.sampleCache;
      } else {
        pts = this._adaptiveSample(coeffs, css.width);
        if (this.useCaching) { this.sampleCache=pts; this.lastCoefficients=cfKey; this.lastViewportKey=vpKey; }
      }
      this.ctx.beginPath();
      let first = true;
      for (const p of pts) {
        const s = this.controller.worldToScreenReal(p.x, p.y);
        if (first) { this.ctx.moveTo(s.x, s.y); first=false; } else { this.ctx.lineTo(s.x, s.y); }
      }
      this.ctx.stroke();
    }

    _renderCurveAffordances(registry, coeffs, previewCoeffs) {
      // Always-visible curve dots and leader lines for CPC anchors (Option 2),
      // and subtle RC curve indicators. Dot size: half the handle radius.
      if (!coeffs || !coeffs.length) return;
      const ctx = this.ctx;
      const px = this.controller.getPixelScale('real');
      const y0 = this.controller.worldToScreenReal(0,0).y;
      const evalAsc = (c,x)=>{ let y=0; for(let i=c.length-1;i>=0;i--) y=y*x+c[i]; return y; };
      const d1 = (c)=>{ if(!c||c.length<=1) return [0]; const o=new Array(c.length-1); for(let i=1;i<c.length;i++) o[i-1]=i*c[i]; return o; };
      const d2 = (c)=> d1(d1(c));
      const newtonExt = (c,x0)=>{ const g=d1(c),h=d2(c); let x=x0; for(let i=0;i<8;i++){ const a=evalAsc(g,x), b=evalAsc(h,x); if(!isFinite(a)||!isFinite(b)||Math.abs(b)<1e-12) break; const xn=x-a/b; if(!isFinite(xn)) break; if(Math.abs(xn-x)<1e-8){x=xn;break;} const step=xn-x; x = Math.abs(step)>10? x+Math.sign(step)*10 : xn; } return x; };

      for (const c of registry.clusters.values()) {
        if (c.type === 'conjugate') {
          const a = c.real, b = Math.abs(c.imag), k = Math.max(1, c.pairs||1);
          let anchorX = a;
          if (this.graphLockedMode === 'extremum') {
            const xStar = newtonExt(coeffs, a);
            anchorX = isFinite(xStar) ? xStar : a;
          }
          const anchorY = evalAsc(coeffs, anchorX);
          const pCurve = this.controller.worldToScreenReal(anchorX, anchorY);
          const pAxis  = this.controller.worldToScreenReal(a, 0);
          // Dashed leader line
          ctx.save();
          ctx.setLineDash([3,3]);
          ctx.strokeStyle = '#CE93D8';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(pAxis.x, y0); ctx.lineTo(pCurve.x, pCurve.y); ctx.stroke();
          ctx.setLineDash([]);
          // Dot on curve (half the handle radius ~ 4 → use 3)
          const r = 3;
          ctx.fillStyle = 'rgba(156,39,176,0.95)';
          ctx.beginPath(); ctx.arc(pCurve.x, pCurve.y, r, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        } else if (c.type === 'real') {
          // Subtle indicator on curve at y=0 (optional, minimal)
          const pos = this.controller.worldToScreenReal(c.x, 0);
          ctx.save();
          ctx.fillStyle = 'rgba(33,150,243,0.7)';
          ctx.beginPath(); ctx.arc(pos.x, pos.y, 2, 0, Math.PI*2); ctx.fill();
          ctx.restore();
        }
      }
    }

    _adaptiveSample(coeffs, cssWidth) {
      const evalAt = (x) => { let y=0; for (let i=coeffs.length-1;i>=0;i--) y = y*x + coeffs[i]; return y; };
      const left  = this.controller.screenToWorldReal(0,0).x;
      const right = this.controller.screenToWorldReal(cssWidth,0).x;
      // Denser base sampling and stricter refinement to avoid visible kinks
      const n0 = Math.min(600, Math.round(cssWidth/2));
      const maxDepth = 10, tol = 0.8; // pixels
      const pts = [];
      const pushSeg = (x1,y1,x2,y2,depth) => {
        if (depth>maxDepth) { pts.push({x:x2,y:y2}); return; }
        const xm=(x1+x2)/2, ym=evalAt(xm);
        const A=this.controller.worldToScreenReal(x1,y1),
              B=this.controller.worldToScreenReal(x2,y2),
              M=this.controller.worldToScreenReal(xm,ym);
        const dist = this._pointToLine(M,A,B);
        // Extra curvature/slope-based refinement in screen space
        const slopeAB = (B.y - A.y) / Math.max(1e-6, (B.x - A.x));
        const slopeAM = (M.y - A.y) / Math.max(1e-6, (M.x - A.x));
        const slopeMB = (B.y - M.y) / Math.max(1e-6, (B.x - M.x));
        const slopeFlip = (slopeAM > 0 && slopeMB < 0) || (slopeAM < 0 && slopeMB > 0);
        const slopeJump = Math.abs(slopeAM - slopeMB) > 1.5 * (1 + Math.abs(slopeAB));
        if (dist>tol || slopeFlip || slopeJump) { pushSeg(x1,y1,xm,ym,depth+1); pushSeg(xm,ym,x2,y2,depth+1); }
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
        const pos = this.controller.worldToScreenReal(c.x, 0);
        let finalPos = pos;
        if (state && state.type==='move' && state.animation) finalPos = animator.interpolatePosition(state.animation, state.progress);
        this.ctx.strokeStyle='rgba(33,150,243,.3)';
        this.ctx.beginPath(); this.ctx.moveTo(finalPos.x,0); this.ctx.lineTo(finalPos.x, css.height); this.ctx.stroke();
        this.ctx.fillStyle='#2196F3'; this.ctx.beginPath(); this.ctx.arc(finalPos.x, finalPos.y, 4, 0, Math.PI*2); this.ctx.fill();
        if (c.multiplicity>1) this._label(finalPos, `×${c.multiplicity}`);
      }
    }
    _renderPreviewRoot(preview) {
      const css = getCanvasCSSSize(this.canvas);
      const pos = this.controller.worldToScreenReal(preview.x, 0);
      this.ctx.strokeStyle='rgba(33,150,243,.6)';
      this.ctx.beginPath(); this.ctx.moveTo(pos.x,0); this.ctx.lineTo(pos.x, css.height); this.ctx.stroke();
      this.ctx.fillStyle='#64B5F6'; this.ctx.beginPath(); this.ctx.arc(pos.x, pos.y, 4, 0, Math.PI*2); this.ctx.fill();
    }
    _renderHandles(registry) {
      const y0 = this.controller.worldToScreenReal(0,0).y;
      const ctx = this.ctx;
      ctx.save();
      for (const c of registry.clusters.values()) {
        if (c.type === 'real') {
          const p = this.controller.worldToScreenReal(c.x, 0);
          ctx.fillStyle = 'rgba(33,150,243,0.9)';
          ctx.beginPath(); ctx.arc(p.x, y0, 3 + Math.min(4, c.multiplicity), 0, Math.PI*2); ctx.fill();
        } else {
          const p = this.controller.worldToScreenReal(c.real, 0);
          ctx.fillStyle = 'rgba(156,39,176,0.95)';
          ctx.beginPath(); ctx.moveTo(p.x, y0-7); ctx.lineTo(p.x+7, y0); ctx.lineTo(p.x, y0+7); ctx.lineTo(p.x-7, y0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#E1BEE7'; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      ctx.restore();
    }
    _label(p, text) {
      this.ctx.font="10px Menlo, Monaco, monospace";
      const m=this.ctx.measureText(text), pad=4;
      this.ctx.fillStyle='rgba(255,255,255,.9)';
      this.ctx.fillRect(p.x+8, p.y-12, m.width+pad*2, 14);
      this.ctx.fillStyle='rgba(0,0,0,.87)';
      this.ctx.fillText(text, p.x+8+pad, p.y-2);
    }

    // Added helpers for axes/grid/readout
    _n(x){ const v=Math.abs(x)<1e-10?0:x; return Number(v).toFixed(3).replace(/\.0+$/, '').replace(/(\.[1-9]*)0+$/, '$1'); }
    _niceStep(target){ const p=Math.pow(10,Math.floor(Math.log10(target))); const c=[1,2,5].map(m=>m*p); let b=c[0],bd=Math.abs(c[0]-target); for(const v of c){const d=Math.abs(v-target); if(d<bd){b=v;bd=d}} const n=10*p; if(Math.abs(n-target)<bd) b=n; return b; }
    _renderAxesAndGrid(){
      const css=getCanvasCSSSize(this.canvas),ctx=this.ctx;
      const left=this.controller.screenToWorldReal(0,0).x;
      const right=this.controller.screenToWorldReal(css.width,0).x;
      const topW=this.controller.screenToWorldReal(0,0).y;
      const botW=this.controller.screenToWorldReal(0,css.height).y;
      const step=this._niceStep(80/this.controller.getPixelScale('real'));
      ctx.save(); ctx.lineWidth=1;
      if(this.showGrid){ ctx.strokeStyle='rgba(255,255,255,0.12)';
        let x0=Math.floor(left/step)*step;
        for(let x=x0;x<=right;x+=step){ const sx=Math.round(this.controller.worldToScreenReal(x,0).x)+0.5; ctx.beginPath(); ctx.moveTo(sx,0); ctx.lineTo(sx,css.height); ctx.stroke(); }
        let y0=Math.floor(botW/step)*step;
        for(let y=y0;y<=topW;y+=step){ const sy=Math.round(this.controller.worldToScreenReal(0,y).y)+0.5; ctx.beginPath(); ctx.moveTo(0,sy); ctx.lineTo(css.width,sy); ctx.stroke(); }
      }
      if(this.showAxes){ ctx.strokeStyle='rgba(255,255,255,0.28)';
        const y0=Math.round(this.controller.worldToScreenReal(0,0).y)+0.5; ctx.beginPath(); ctx.moveTo(0,y0); ctx.lineTo(css.width,y0); ctx.stroke();
        const x0px=Math.round(this.controller.worldToScreenReal(0,0).x)+0.5; ctx.beginPath(); ctx.moveTo(x0px,0); ctx.lineTo(x0px,css.height); ctx.stroke();
        ctx.fillStyle='rgba(255,255,255,0.7)'; ctx.font="10px Menlo, Monaco, monospace";
        let xs=Math.floor(left/step)*step;
        for(let x=xs;x<=right;x+=step){ const sx=this.controller.worldToScreenReal(x,0).x; ctx.fillText(this._n(x), sx+2, y0-2); }
        let ys=Math.floor(botW/step)*step;
        for(let y=ys;y<=topW;y+=step){ const sy=this.controller.worldToScreenReal(0,y).y; ctx.fillText(this._n(y), x0px+4, sy-2); }
        ctx.strokeStyle='rgba(255,255,255,0.5)'; const t=6;
        for(let x=xs;x<=right;x+=step){ const sx=Math.round(this.controller.worldToScreenReal(x,0).x)+0.5; ctx.beginPath(); ctx.moveTo(sx,y0); ctx.lineTo(sx,y0+t); ctx.stroke(); }
        for(let y=ys;y<=topW;y+=step){ const sy=Math.round(this.controller.worldToScreenReal(0,y).y)+0.5; ctx.beginPath(); ctx.moveTo(x0px,sy); ctx.lineTo(x0px-t,sy); ctx.stroke(); }
      }
      ctx.restore();
    }
    _renderCursorReadout(text){ const ctx=this.ctx,pad=6; ctx.save(); ctx.font="11px Menlo, Monaco, monospace"; const w=ctx.measureText(text).width+pad*2,h=18; ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(8,8,w,h); ctx.fillStyle='#fff'; ctx.fillText(text,8+pad,8+h-6); ctx.restore(); }
  }

  // -------------------- EventManager.js ------------------------
  class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
      this.controller = controller;
      this.complexCanvas = complexCanvas;
      this.realCanvas = realCanvas;
      this.isDragging = false;
      this.isPanning = false;
      this.spaceDown = false;
      this.prevPinch = null;
      this.hoveredId = null;
      this._panStart = { x: 0, y: 0 };
      this._panOffsetStart = { x: 0, y: 0 };
      // Curve drag state (real pane)
      this.isCurveDragging = false;
      this._curveStartWorldX = 0;
      this._curveDx = 0;

      // Make canvases focusable so key handlers are reliable
      this.complexCanvas.setAttribute('tabindex', '0');
      this.realCanvas.setAttribute('tabindex', '0');
      this.complexCanvas.addEventListener('mouseenter', () => this.complexCanvas.focus());
      this.realCanvas.addEventListener('mouseenter', () => this.realCanvas.focus());

      // Enable interactions on both panes: complex and real
      this._mouse(complexCanvas);
      this._mouse(realCanvas);
      this._touch(complexCanvas);
      this._keys();
    }

    // --- Option 2 helpers: polynomial eval and nearest extremum ---
    _evalPolyAsc(coeffs, x) {
      let y = 0; for (let i = coeffs.length - 1; i >= 0; i--) y = y * x + coeffs[i]; return y;
    }
    _derivCoeffsAsc(coeffs) {
      if (!coeffs || coeffs.length <= 1) return [0];
      const out = new Array(coeffs.length - 1);
      for (let i = 1; i < coeffs.length; i++) out[i - 1] = i * coeffs[i];
      return out;
    }
    _secondDerivCoeffsAsc(coeffs) { return this._derivCoeffsAsc(this._derivCoeffsAsc(coeffs)); }
    _nearestExtremumNear(coeffs, x0) {
      const d1 = this._derivCoeffsAsc(coeffs);
      const d2 = this._secondDerivCoeffsAsc(coeffs);
      let x = x0;
      for (let i = 0; i < 8; i++) {
        const g = this._evalPolyAsc(d1, x), h = this._evalPolyAsc(d2, x);
        if (!isFinite(g) || !isFinite(h) || Math.abs(h) < 1e-12) break;
        const xn = x - g / h;
        if (!isFinite(xn)) break;
        if (Math.abs(xn - x) < 1e-8) { x = xn; break; }
        const step = xn - x; x = Math.abs(step) > 10 ? x + Math.sign(step) * 10 : xn;
      }
      return x;
    }

    _mouse(canvas) {
      canvas.addEventListener('mousedown', (e) => {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;

        // Pan when: Space held or Middle button
        if (this.spaceDown || e.button === 1) {
          e.preventDefault();
          this.isPanning = true;
          this._panStart = { x: e.clientX, y: e.clientY };
          const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
          const vo = this.controller.getViewportOffset(pane);
          this._panOffsetStart = { x: vo.x, y: vo.y, pane };
          canvas.style.cursor = 'grabbing';
          return;
        }

        // Left-button drag of clusters or graph handles
        if (e.button === 0) {
          // Graph-handle drag on real canvas
          if (canvas === this.realCanvas && !this.isPanning) {
            const world = this.controller.screenToWorldReal(x, y);
            const hit = this._hitGraphHandle(world, x, y);
            if (hit) {
              const mode = (this.visualizationEngine && this.visualizationEngine.graphLockedMode) || 'a';
              // Precompute constants depending on mode for CPC handle
              if (hit.kind === 'cpcB' && this.visualizationEngine && this.visualizationEngine.poly) {
                try {
                  const coeffs = this.visualizationEngine.poly.coefficients || [];
                  const a = hit.baseA;
                  const k = Math.max(1, hit.pairs || 1);
                  if (mode === 'extremum') {
                    const xStar = this._nearestExtremumNear(coeffs, a);
                    const Pstar = this._evalPolyAsc(coeffs, xStar);
                    const b0 = Math.max(1e-12, Math.abs(hit.baseB || 0));
                    const denom = Math.pow(Math.max(1e-12, (xStar - a) * (xStar - a) + b0 * b0), k);
                    hit.xStar = xStar;
                    hit.Rstar = Pstar / denom;
                  } else {
                    const Pa = this._evalPolyAsc(coeffs, a);
                    const b0 = Math.max(1e-12, Math.abs(hit.baseB || 0));
                    const denom = Math.pow(b0, 2 * k);
                    hit.Ga = (Math.abs(denom) > 1e-12) ? (Pa / denom) : 0;
                  }
                } catch (_) { /* ignore */ }
              }
              // Temporarily disable tick snapping during graph drag; remember previous state
              this._tickSnapState = this.controller && this.controller.ticks ? {
                enabled: !!this.controller.ticks.enabled,
                xStep: this.controller.ticks.xStep,
                yStep: this.controller.ticks.yStep,
                offsetX: this.controller.ticks.offsetX,
                offsetY: this.controller.ticks.offsetY
              } : null;
              if (this._tickSnapState && this._tickSnapState.enabled && typeof this.controller.disableTicks === 'function') {
                this.controller.disableTicks();
              }
              this.isGraphDragging = true;
              this.graphTarget = { ...hit, startWorld: world };
              this.controller.setSelectedClusterId(hit.id);
              if (this.visualizationEngine && typeof this.visualizationEngine.setSelectedClusterId === 'function') this.visualizationEngine.setSelectedClusterId(hit.id);
              canvas.style.cursor = 'grabbing';
              return;
            }
            // Curve drag (near-curve click) — horizontal translate
            if (this.visualizationEngine && this.visualizationEngine.poly && typeof this.visualizationEngine.poly.evaluate === 'function') {
              const tol = (typeof Tolerances!=='undefined' && Tolerances.pixels?.selection) ? Tolerances.pixels.selection : 15;
              const yCurve = this.visualizationEngine.poly.evaluate(world.x);
              const sy = this.controller.worldToScreenReal(0, yCurve).y;
              if (Math.abs(sy - y) < tol) {
                // Start curve drag
                this.isCurveDragging = true;
                this._curveStartWorldX = world.x;
                this._curveDx = 0;
                // Clear any lingering preview overlays so complex pane cannot draw ghosts
                this.visualizationEngine && this.visualizationEngine.clearOverlayPreview && this.visualizationEngine.clearOverlayPreview();
                // Temporarily disable tick snapping for consistency with other drags
                this._tickSnapState = this.controller && this.controller.ticks ? { ...this.controller.ticks } : null;
                if (this._tickSnapState && this._tickSnapState.enabled && typeof this.controller.disableTicks === 'function') this.controller.disableTicks();
                canvas.style.cursor = 'grabbing';
                return;
              }
            }
          }
          const started = this.controller.handleMouseDown(x, y, e.shiftKey, e.altKey);
          this.isDragging = !!started;
          if (this.isDragging) canvas.style.cursor = 'grabbing';
          if (started) {
            if (this.visualizationEngine) {
              if (typeof this.visualizationEngine.setSelectedClusterId === 'function') {
                this.visualizationEngine.setSelectedClusterId(this.controller.selectedClusterId);
              }
              if (this.visualizationEngine.uiHooks && typeof this.visualizationEngine.uiHooks.onSelectionChange === 'function') {
                this.visualizationEngine.uiHooks.onSelectionChange(this.controller);
              }
            }
          }
        }
      });

      // Prevent default auxclick auto-scroll for middle button
      canvas.addEventListener('auxclick', (e) => {
        if (e.button === 1) e.preventDefault();
      });

      // Avoid context menu popping during pan attempts
      canvas.addEventListener('contextmenu', (e) => {
        if (this.isPanning) e.preventDefault();
      });

      canvas.addEventListener('mousemove', (e) => {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        if (this.isPanning) {
          const dx = e.clientX - this._panStart.x;
          const dy = e.clientY - this._panStart.y;
          const pane = this._panOffsetStart.pane || ((canvas === this.complexCanvas) ? 'complex' : 'real');
          this.controller.setViewportOffsetFor(pane, this._panOffsetStart.x + dx, this._panOffsetStart.y + dy);
        } else if (this.isDragging) {
          this.controller.handleMouseMove(x, y);
        } else if (this.isGraphDragging) {
          const world = this.controller.screenToWorldReal(x, y);
          const t = this.graphTarget;
          if (t && this.visualizationEngine) {
            if (t.kind === 'rc') {
              const dxw = world.x - t.startWorld.x;
              const newX = t.baseX + dxw;
              this.visualizationEngine.setGraphPreview(t.id, { id:t.id, type:'rc', x:newX }, { type:'real', x:newX, multiplicity:t.multiplicity||1, id:'preview_graph' });
            } else if (t.kind === 'cpcB') {
              const mode = (this.visualizationEngine && this.visualizationEngine.graphLockedMode) || 'a';
              const a = t.baseA;
              const yTarget = world.y; // world y under cursor
              const px = this.controller.getPixelScale('real');
              const minB = Math.max(1 / px, (typeof AxisSnap!=='undefined'?AxisSnap.enter:2) / px * 0.5);
              const k = Math.max(1, t.pairs || 1);
              let newB = t.baseB;
              if (mode === 'extremum') {
                const xStar = (typeof t.xStar === 'number' && isFinite(t.xStar)) ? t.xStar : a;
                const Rstar = (typeof t.Rstar === 'number' && isFinite(t.Rstar)) ? t.Rstar : 0;
                const absR = Math.max(1e-9, Math.abs(Rstar));
                const S = Math.pow(Math.abs(yTarget) / absR, 1/Math.max(1, k));
                const baseSq = (xStar - a) * (xStar - a);
                newB = Math.sqrt(Math.max(0, S - baseSq));
              } else {
                const Ga = (typeof t.Ga === 'number' && isFinite(t.Ga)) ? t.Ga : 0;
                const absG = Math.max(1e-9, Math.abs(Ga));
                newB = Math.pow(Math.abs(yTarget) / absG, 1/(2*k));
              }
              newB = Math.max(minB, Math.abs(newB));
              this.visualizationEngine.setGraphPreview(t.id, { id:t.id, type:'cpc', a:t.baseA, b:newB }, { type:'conjugate', real:t.baseA, imag:newB, pairs:t.pairs||1, id:'preview_graph' });
            }
          }
        } else if (this.isCurveDragging) {
          const world = this.controller.screenToWorldReal(x, y);
          let dxw = world.x - this._curveStartWorldX;
          // Tick snap DX if enabled
          const ticks = this.controller && this.controller.ticks;
          if (ticks && ticks.enabled && ticks.xStep && ticks.xStep > 0) {
            dxw = Math.round(dxw / ticks.xStep) * ticks.xStep;
          }
          this._curveDx = dxw;
          if (this.visualizationEngine && typeof this.visualizationEngine.setCurveTranslatePreview === 'function') {
            this.visualizationEngine.setCurveTranslatePreview(dxw);
          }
        } else {
          const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
          this.updateHover(x, y, pane);
          // Update cursor readout in viz engine for this pane
          if (this.visualizationEngine && typeof this.visualizationEngine.setCursor === 'function') {
            const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
            const world = pane==='real' ? this.controller.screenToWorldReal(x, y) : this.controller.screenToWorld(x, y);
            this.visualizationEngine.setCursor(pane, world);
          }
        }
      });

      const finishPanOrDrag = () => {
        if (this.isPanning) {
          this.isPanning = false;
          canvas.style.cursor = this.hoveredId ? 'grab' : 'default';
        } else if (this.isDragging) {
          this.controller.handleMouseUp();
          this.isDragging = false;
          canvas.style.cursor = this.hoveredId ? 'grab' : 'default';
        } else if (this.isGraphDragging) {
          // Commit graph drag via controller.applyEdits
          const t = this.graphTarget;
          this.isGraphDragging = false;
          this.graphTarget = null;
          if (this.visualizationEngine) this.visualizationEngine.clearGraphPreview();
          if (t && this.controller) {
            if (t.kind === 'rc') {
              // Use current preview as source of truth if present
              // Compute world under cursor is not reliable here; keep last preview delta
              // We rely on last setGraphPreview override having updated this.visualizationEngine._preview
              const pv = this.visualizationEngine && this.visualizationEngine._preview;
              const x = (pv && pv.type==='real') ? pv.x : t.baseX;
              this.controller.applyEdits({ x }, 'graph');
            } else if (t.kind === 'cpcB') {
              const pv = this.visualizationEngine && this.visualizationEngine._preview;
              const b = (pv && pv.type==='conjugate') ? Math.abs(pv.imag) : t.baseB;
              this.controller.applyEdits({ b }, 'graph');
            }
          }
          // Restore tick snapping if it was enabled before graph drag
          if (this._tickSnapState && this._tickSnapState.enabled && typeof this.controller.enableTicks === 'function') {
            this.controller.enableTicks({
              xStep: this._tickSnapState.xStep,
              yStep: this._tickSnapState.yStep,
              offsetX: this._tickSnapState.offsetX,
              offsetY: this._tickSnapState.offsetY
            });
          }
          this._tickSnapState = null;
          canvas.style.cursor = this.hoveredId ? 'grab' : 'default';
        } else if (this.isCurveDragging) {
          // Commit curve drag: translate all clusters by _curveDx horizontally
          const dxw = this._curveDx || 0;
          this.isCurveDragging = false; this._curveDx = 0;
          if (this.visualizationEngine) this.visualizationEngine.clearCurveTranslatePreview?.();
          // Small threshold to avoid accidental clicks
          const px = this.controller.getPixelScale('real');
          if (Math.abs(dxw) * px >= ((typeof Tolerances!=='undefined' && Tolerances.pixels?.minMove) ? Tolerances.pixels.minMove : 1)) {
            try {
              this.controller.beginUndoOperation?.();
              // Work on a stable snapshot to avoid any iteration surprises
              const items = Array.from(this.controller.registry.clusters.values()).map(c => ({ id:c.id, type:c.type, x:c.x, a:c.real, b:c.imag }));
              try { console.log('[curve-drag] commit start', { dxw, count: items.length, items: items.map(i => ({id:i.id, type:i.type, x:i.x ?? i.a, b:i.b})) }); } catch(_) {}
              this.controller.registry.beginBatch?.('curve-drag');
              for (const it of items) {
                const c = this.controller.registry.getCluster ? this.controller.registry.getCluster(it.id) : null;
                if (!c) continue;
                if (c.type === 'real') c.x = it.x + dxw; else if (c.type === 'conjugate') c.real = it.a + dxw;
              }
              // Emit one consolidated change payload
              this.controller.registry.emitChange({ reason:'bulk-translate', dx: dxw, origin:'curve-drag' });
              this.controller.registry.endBatch?.('curve-drag');
              this.controller.commitUndoOperation?.();
              // Sanity: ensure every cluster moved by dx (guard against rare desync)
              try {
                const anomalies = [];
                for (const it of items) {
                  const c = this.controller.registry.getCluster ? this.controller.registry.getCluster(it.id) : null;
                  if (!c) continue;
                  if (c.type === 'real' && Math.abs((c.x - it.x) - dxw) > 1e-9) { anomalies.push({id:c.id, type:'real', before:it.x, after:c.x}); c.x = it.x + dxw; }
                  if (c.type === 'conjugate' && Math.abs((c.real - it.a) - dxw) > 1e-9) { anomalies.push({id:c.id, type:'conjugate', before:it.a, after:c.real}); c.real = it.a + dxw; }
                }
                if (anomalies.length) console.warn('[curve-drag] anomalies corrected', anomalies);
                else try { console.log('[curve-drag] commit ok'); } catch(_) {}
              } catch(_) {}
            } catch(_) {
              // best-effort rollback
              this.controller.rollbackUndoOperation?.();
            }
          }
          // Restore tick snapping
          if (this._tickSnapState && this._tickSnapState.enabled && typeof this.controller.enableTicks === 'function') this.controller.enableTicks(this._tickSnapState);
          this._tickSnapState = null;
          canvas.style.cursor = this.hoveredId ? 'grab' : 'default';
        }
      };
      canvas.addEventListener('mouseup', finishPanOrDrag);
      canvas.addEventListener('mouseleave', (e) => {
        finishPanOrDrag();
        // Clear cursor for this pane on leave to hide readout
        if (this.visualizationEngine && typeof this.visualizationEngine.setCursor === 'function') {
          const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
          this.visualizationEngine.setCursor(pane, null);
        }
      });

      canvas.addEventListener('wheel', (e) => {
        if (this.isDragging || this.isPanning) return;
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
        const world = pane==='real' ? this.controller.screenToWorldReal(sx, sy) : this.controller.screenToWorld(sx, sy);
        const old = this.controller.getPixelScale(pane);
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        const next = Math.max(1e-6, Math.min(1e6, old * factor));
        const before = pane==='real' ? this.controller.worldToScreenReal(world.x, world.y) : this.controller.worldToScreen(world.x, world.y);
        
        if (pane==='real') this.controller.setPixelScaleFor('real', next); else this.controller.setPixelScaleFor('complex', next);
        const after  = pane==='real' ? this.controller.worldToScreenReal(world.x, world.y) : this.controller.worldToScreen(world.x, world.y);
        const dx = before.x - after.x, dy = before.y - after.y;
        const vo = this.controller.getViewportOffset(pane);
        this.controller.setViewportOffsetFor(pane, vo.x + dx, vo.y + dy);
      }, { passive:false });

      // Click to select hovered cluster when not dragging
      canvas.addEventListener('click', () => {
        if (this.isDragging) return;
        if (this.hoveredId) {
          this.controller.setSelectedClusterId(this.hoveredId);
          if (this.visualizationEngine) {
            if (typeof this.visualizationEngine.setSelectedClusterId === 'function') {
              this.visualizationEngine.setSelectedClusterId(this.hoveredId);
            }
            if (this.visualizationEngine.uiHooks && typeof this.visualizationEngine.uiHooks.onSelectionChange === 'function') {
              this.visualizationEngine.uiHooks.onSelectionChange(this.controller);
            }
          }
        }
      });
    }

    updateHover(screenX, screenY, pane = 'complex') {
      const world = pane==='real' ? this.controller.screenToWorldReal(screenX, screenY)
                                  : this.controller.screenToWorld(screenX, screenY);
      const px = this.controller.getPixelScale(pane);
      const sel = (typeof Tolerances !== 'undefined' && Tolerances.pixels) ? Tolerances.pixels.selection : 15;
      let bestId = null;
      let bestDist = Infinity;

      for (const c of this.controller.registry.clusters.values()) {
        if (c.type === 'real') {
          const d = Math.hypot((c.x - world.x) * px, (0 - world.y) * px);
          if (d < sel && d < bestDist) { bestDist = d; bestId = c.id; }
        } else {
          let d = Math.hypot((c.real - world.x) * px, (c.imag - world.y) * px);
          if (d < sel && d < bestDist) { bestDist = d; bestId = c.id; }
          d = Math.hypot((c.real - world.x) * px, (-c.imag - world.y) * px);
          if (d < sel && d < bestDist) { bestDist = d; bestId = c.id; }
        }
      }

      this.hoveredId = bestId;
      // cursor style on current canvas only
      const target = (pane==='real') ? this.realCanvas : this.complexCanvas;
      target.style.cursor = bestId ? 'grab' : 'default';
      if (this.visualizationEngine && this.visualizationEngine.setHoveredClusterId) {
        this.visualizationEngine.setHoveredClusterId(bestId);
      }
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
          const pane = (canvas === this.complexCanvas) ? 'complex' : 'real';
          const world = pane==='real' ? this.controller.screenToWorldReal(sx, sy) : this.controller.screenToWorld(sx, sy);

          const old = this.controller.getPixelScale(pane);
          const next = Math.max(1e-6, Math.min(1e6, old * scaleFactor));
          const before = pane==='real' ? this.controller.worldToScreenReal(world.x, world.y) : this.controller.worldToScreen(world.x, world.y);
          if (pane==='real') this.controller.setPixelScaleFor('real', next); else this.controller.setPixelScale(next);
          const after  = pane==='real' ? this.controller.worldToScreenReal(world.x, world.y) : this.controller.worldToScreen(world.x, world.y);
          const dx = before.x - after.x, dy = before.y - after.y;
          const vo = this.controller.getViewportOffset(pane);
          this.controller.setViewportOffsetFor(pane, vo.x + dx, vo.y + dy);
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
        // Alt while dragging → enable snap-to-nice-step
        if (e.key === 'Alt') {
          if (this.isDragging && this.controller.setAltSnapActive) this.controller.setAltSnapActive(true);
        }
        // Arrow-key nudge binds (T1). Commit immediately via controller.
        if (!this.isDragging && !this.isPanning && !(e.ctrlKey || e.metaKey)) {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const step = e.shiftKey ? 0.5 : 0.05; // world units
            let dx = 0, dy = 0;
            if (e.key === 'ArrowLeft')  dx = -step;
            if (e.key === 'ArrowRight') dx =  step;
            if (e.key === 'ArrowUp')    dy =  step;
            if (e.key === 'ArrowDown')  dy = -step;

            // Select hovered on first use if none selected
            if (!this.controller.selectedClusterId && this.hoveredId) {
              this.controller.setSelectedClusterId(this.hoveredId);
            }
            if (this.controller && typeof this.controller.nudgeSelected === 'function') {
              const ok = this.controller.nudgeSelected(dx, dy, { commit: true, origin: 'nudge' });
              if (ok) e.preventDefault();
            }
          }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            if (this.visualizationEngine) this.visualizationEngine.handleRedo();
          } else {
            if (this.visualizationEngine) this.visualizationEngine.handleUndo();
          }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          if (this.visualizationEngine) this.visualizationEngine.handleRedo();
        }
        if (e.key.toLowerCase() === 'f' && !this.spaceDown) {
          // Auto-fit viewport to all clusters in complex canvas size
          const rect = this.complexCanvas.getBoundingClientRect();
          this.controller.autoFit(40, { width: rect.width, height: rect.height });
        }
        if (e.key === 'Escape' && !this.isDragging) {
          // Clear selection
          this.controller.setSelectedClusterId(null);
          if (this.visualizationEngine) {
            if (typeof this.visualizationEngine.setSelectedClusterId === 'function') {
              this.visualizationEngine.setSelectedClusterId(null);
            }
            if (this.visualizationEngine.uiHooks && typeof this.visualizationEngine.uiHooks.onSelectionChange === 'function') {
              this.visualizationEngine.uiHooks.onSelectionChange(this.controller);
            }
          }
        }
        if (e.code === 'Space' && !this.spaceDown) {
          e.preventDefault();
          this.spaceDown = true;
          // If hovering a draggable, show grab cursor
          this.complexCanvas.style.cursor = 'grab';
          this.realCanvas.style.cursor = 'grab';
        }
      });
      document.addEventListener('keyup', (e) => {
        if (e.code === 'Space') {
          e.preventDefault();
          this.spaceDown = false;
          if (!this.isPanning && !this.isDragging) {
            const cursor = this.hoveredId ? 'grab' : 'default';
            this.complexCanvas.style.cursor = cursor;
            this.realCanvas.style.cursor = cursor;
          }
        }
        if (e.key === 'Alt') {
          if (this.isDragging && this.controller.setAltSnapActive) this.controller.setAltSnapActive(false);
        }
      });
    }
    _dist(a,b){ return Math.hypot(b.clientX-a.clientX, b.clientY-a.clientY); }
    setVisualizationEngine(engine){ this.visualizationEngine = engine; }

    _hitGraphHandle(world, sx, sy){
      const tol = (typeof Tolerances!=='undefined' && Tolerances.pixels && Tolerances.pixels.selection) ? Tolerances.pixels.selection : 15;
      let best=null, bestDist=Infinity;
      const coeffs = (this.visualizationEngine && this.visualizationEngine.poly) ? this.visualizationEngine.poly.coefficients : null;
      const mode = (this.visualizationEngine && this.visualizationEngine.graphLockedMode) || 'a';
      for (const c of this.controller.registry.clusters.values()) {
        if (c.type==='real') {
          const p = this.controller.worldToScreenReal(c.x, 0);
          const d = Math.hypot(p.x - sx, p.y - sy);
          if (d < tol && d < bestDist) { bestDist=d; best={ id:c.id, kind:'rc', baseX:c.x, multiplicity:c.multiplicity } }
        } else {
          // Axis diamond
          const pAxis = this.controller.worldToScreenReal(c.real, 0);
          const dAxis = Math.hypot(pAxis.x - sx, pAxis.y - sy);
          if (dAxis < tol && dAxis < bestDist) {
            bestDist=dAxis; best={ id:c.id, kind:'cpcB', baseA:c.real, baseB:Math.abs(c.imag), pairs:c.pairs };
          }
          // Curve dot (anchor)
          if (coeffs) {
            try {
              const anchorX = (mode==='extremum' && typeof this._nearestExtremumNear==='function') ? this._nearestExtremumNear(coeffs, c.real) : c.real;
              const evalAsc = (cs,x)=>{ let y=0; for(let i=cs.length-1;i>=0;i--) y=y*x+cs[i]; return y; };
              const anchorY = evalAsc(coeffs, anchorX);
              const pCurve = this.controller.worldToScreenReal(anchorX, anchorY);
              const dCurve = Math.hypot(pCurve.x - sx, pCurve.y - sy);
              if (dCurve < tol && dCurve < bestDist) {
                bestDist=dCurve;
                best={ id:c.id, kind:'cpcB', baseA:c.real, baseB:Math.abs(c.imag), pairs:c.pairs };
                if (mode==='extremum') best.xStar = anchorX;
              }
            } catch(_) {}
          }
        }
      }
      return best;
    }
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
      this.options    = { overlapThreshold:20, overlapStarRadius:15, performanceBudget:100, adaptiveSamplingCache:true, showMergeHints:true, showModeBadges:true, showOverlapSeparation:false, debugViewports:true, graphLockedMode:'a', ...options };

      this.complex = new ComplexPlaneRenderer(complexCanvas, controller, this.options);
      this.real    = new RealGraphRenderer(realCanvas, controller, this.options);

      // Graph‑locked mode for CPC curve mapping: 'a' (default) or 'extremum'
      this.graphLockedMode = this.options.graphLockedMode || 'a';
      this.real.graphLockedMode = this.graphLockedMode;
      this.poly    = new PolynomialCalculator(registry, controller);

      this.animator = new AnimationManager();
      this.perf     = new PerformanceMonitor(this.options.performanceBudget);

      this.events = new EventManager(complexCanvas, realCanvas, controller);
      this.events.setVisualizationEngine(this);

      this._connectCallbacks();
      // Coalesce polynomial recomputes
      this._polyDirty = true;
      // Subscribe to registry changes for non-drag updates
      if (this.registry && typeof this.registry.subscribe === 'function') {
        const isClear = (evt) => {
          if (!evt) return false;
          if (evt.payload && evt.payload.reason === 'clear') return true;
          if (Array.isArray(evt.changes)) return evt.changes.some(c => c && c.reason === 'clear');
          return false;
        };
        this._unsubscribeRegistry = this.registry.subscribe((evt) => {
          if (!evt || evt.type !== 'change') return;
          // Reset visuals if this is a clear event
          if (isClear(evt)) {
            this._preview = null;
            this.complex.setAxisGlowActive(false);
            if (this.setHoveredClusterId) this.setHoveredClusterId(null);
          }
          // Any change event marks polynomial dirty; recompute next frame
          this.requestPolynomialUpdate();
        });
      }
      this._loop();
    }

    _loop() {
      const tick = () => {
        const t0 = performance.now();
        this.animator.update();
        // Expire invalid flash (350ms)
        if (this._invalid && (performance.now() - this._invalid.start > (this._invalid.duration || 350))) {
          this._invalid = null;
        }
        // Apply pending polynomial update once per frame
        if (this._polyDirty) { this._updatePolynomial(); this._polyDirty = false; }
        this.complex.render(this.registry, this.animator, this._preview, this._draggingId, this._merge, this._mode, this._invalid, this._cursorComplex);
        this.real._cursor = this._cursorReal; // pass via property for readout
        this.real._coeffs = this.poly.coefficients;
        this.real.render(this.registry, this.poly.coefficients, this.animator, this._preview, this._cursorReal, this._previewGraphCoeffs);
        const dt = performance.now() - t0;
        this.perf.record(dt);
        if (this.options.debugViewports) this._drawViewportOverlays();
        // Optional FPS overlay
        if (this.options.showFps) {
          const ctx = this.complex.ctx; const txt = `${Math.round(1000/Math.max(1,dt))} FPS  ${dt.toFixed(1)} ms`;
          ctx.save(); ctx.font = "11px Menlo, Monaco, monospace"; ctx.fillStyle='rgba(0,0,0,0.5)'; const m=ctx.measureText(txt); ctx.fillRect(8,28,m.width+12,18); ctx.fillStyle='#fff'; ctx.fillText(txt,14,42); ctx.restore();
        }
        requestAnimationFrame(tick);
      };
      tick();
    }

    _connectCallbacks() {
      const c = this.controller;

      c.setCallback('onDragStart',   (state) => {
        this._draggingId = state && state.cluster ? state.cluster.id : null;
        this._mode = null; // reset mode at drag start so badges don't persist
      });
      c.setCallback('onDragUpdate',  (state) => { this._draggingId = state && state.cluster ? state.cluster.id : null; });
      c.setCallback('onDragEnd',     (state, committed) => {
        this._draggingId = null;
        this._preview = null; // clear stale preview after drag ends
        this._merge = null;
        this._mode = null;
        if (committed) this.requestPolynomialUpdate();
        if (this.uiHooks && typeof this.uiHooks.onHistoryChange === 'function') this.uiHooks.onHistoryChange(this.controller);
      });
      c.setCallback('onModeChange',  (mode) => { this._mode = mode; });
      c.setCallback('onPreviewUpdate', (preview) => { this._preview = preview; });
      c.setCallback('onMergeTargetChange', (cand) => { this._merge = cand; });
      c.setCallback('onAxisSnapChange', (near) => { this.complex.setAxisGlowActive(!!near); });
      c.setCallback('onError', (msg) => {
        console.error('Visualization error:', msg);
        if (this._draggingId) {
          this._invalid = { clusterId: this._draggingId, message: msg, start: performance.now(), duration: 350 };
        }
      });
    }

    // Compute coefficients for Q(x) = P(x - dx) given ascending coeffs
    _translateCoeffsAsc(coeffs, dx) {
      const n = coeffs.length - 1; if (n <= 0) return coeffs.slice();
      const out = new Array(coeffs.length).fill(0);
      // c'_k = \sum_{i=k..n} c_i * C(i,k) * (-dx)^(i-k)
      for (let i = 0; i <= n; i++) {
        let bin = 1;            // C(i, i)
        let pow = 1;            // (-dx)^0
        for (let k = i; k >= 0; k--) {
          out[k] += coeffs[i] * bin * pow;
          // update for next k-1
          const nextK = k - 1;
          if (nextK >= 0) {
            bin = bin * (k) / (i - nextK); // C(i,k-1) from C(i,k)
            pow *= (-dx);
          }
        }
      }
      return out;
    }

    setCurveTranslatePreview(dx) {
      try {
        const src = this.poly && this.poly.coefficients ? this.poly.coefficients : null;
        if (!src) return;
        this._previewGraphCoeffs = this._translateCoeffsAsc(src, dx);
      } catch (_) {}
    }

    clearCurveTranslatePreview() { this._previewGraphCoeffs = null; }

    setGraphLockedMode(mode) {
      const m = mode === 'extremum' ? 'extremum' : 'a';
      this.graphLockedMode = m;
      if (this.real) this.real.graphLockedMode = m;
    }

    // Public helper: clear any drag/preview overlays that could persist
    clearOverlayPreview() {
      this._preview = null;
      this._merge = null;
      this._draggingId = null;
    }

    handleUndo() {
      this.controller.undo();
      this.requestPolynomialUpdate();
      if (this.uiHooks && typeof this.uiHooks.onHistoryChange === 'function') this.uiHooks.onHistoryChange(this.controller);
    }

    handleRedo() {
      if (typeof this.controller.redo === 'function') {
        this.controller.redo();
        this.requestPolynomialUpdate();
        if (this.uiHooks && typeof this.uiHooks.onHistoryChange === 'function') this.uiHooks.onHistoryChange(this.controller);
      }
    }

    destroy() {
      if (this._unsubscribeRegistry) {
        try { this._unsubscribeRegistry(); } catch (_) {}
        this._unsubscribeRegistry = null;
      }
    }

    // EventManager calls this to update hover visual
    setHoveredClusterId(id) {
      this.complex.setHoveredClusterId(id);
    }

    setSelectedClusterId(id) {
      if (this.complex && typeof this.complex.setSelectedClusterId === 'function') {
        this.complex.setSelectedClusterId(id);
      }
    }

    // Public: toggle visual features (future UI can call this)
    setDisplayOptions(opts = {}) {
      const { showMergeHints, showModeBadges, showOverlapSeparation, showAxes, showGrid, showCursorReadout, showCrosshair } = opts;
      if (typeof showMergeHints === 'boolean') this.complex.showMergeHints = showMergeHints;
      if (typeof showModeBadges === 'boolean') this.complex.showModeBadges = showModeBadges;
      if (typeof showOverlapSeparation === 'boolean') this.complex.showOverlapSeparation = showOverlapSeparation;
      if (typeof showAxes === 'boolean') { this.complex.showAxes = showAxes; this.real.showAxes = showAxes; }
      if (typeof showGrid === 'boolean') { this.complex.showGrid = showGrid; this.real.showGrid = showGrid; }
      if (typeof showCursorReadout === 'boolean') { this.complex.showCursorReadout = showCursorReadout; this.real.showCursorReadout = showCursorReadout; }
      if (typeof showCrosshair === 'boolean') this.complex.showCrosshair = showCrosshair;
    }

    // Public: allow UI to receive history updates
    setUIHooks(hooks = {}) {
      this.uiHooks = hooks;
    }

    // Compute preview coefficients overriding a single cluster
    _coeffsWithOverride(targetId, override) {
      let coeffs = [1];
      const mulL = (r)=>{ const out = new Array(coeffs.length+1).fill(0); for(let i=0;i<coeffs.length;i++){ out[i]+=coeffs[i]*(-r); out[i+1]+=coeffs[i]; } coeffs=out; };
      const mulQ = (q1,q0)=>{ const out = new Array(coeffs.length+2).fill(0); for(let i=0;i<coeffs.length;i++){ out[i]+=coeffs[i]*q0; out[i+1]+=coeffs[i]*q1; out[i+2]+=coeffs[i]; } coeffs=out; };
      for (const c of this.registry.clusters.values()) {
        if (c.type==='real') {
          const r = (override && override.id===c.id && override.type==='rc' && typeof override.x==='number') ? override.x : c.x;
          for (let i=0;i<c.multiplicity;i++) mulL(r);
        } else {
          const a = (override && override.id===c.id && override.type==='cpc' && typeof override.a==='number') ? override.a : c.real;
          const b = (override && override.id===c.id && override.type==='cpc' && typeof override.b==='number') ? Math.abs(override.b) : Math.abs(c.imag);
          const q1 = -2*a, q0 = a*a + b*b;
          for (let i=0;i<c.pairs;i++) mulQ(q1,q0);
        }
      }
      return coeffs;
    }

    setGraphPreview(targetId, override, previewCluster=null) {
      this._previewGraphCoeffs = this._coeffsWithOverride(targetId, override);
      if (previewCluster) this._preview = previewCluster;
    }

    clearGraphPreview() { this._previewGraphCoeffs = null; }

    _drawViewportOverlays() {
      // Complex overlay
      try {
        const cpx = this.controller.getPixelScale('complex');
        const co  = this.controller.getViewportOffset('complex');
        const rcx = this.controller.getPixelScale('real');
        const ro  = this.controller.getViewportOffset('real');
        const draw = (ctx, text) => {
          ctx.save();
          ctx.font = '11px Menlo, Monaco, monospace';
          const pad = 6; const w = ctx.measureText(text).width + pad*2; const h = 18;
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(6, 6, w, h);
          ctx.fillStyle = '#fff'; ctx.fillText(text, 6+pad, 6+h-6);
          ctx.restore();
        };
        draw(this.complex.ctx, `complex s=${cpx.toFixed(2)} o=(${co.x.toFixed(0)},${co.y.toFixed(0)})`);
        draw(this.real.ctx,    `real    s=${rcx.toFixed(2)} o=(${ro.x.toFixed(0)},${ro.y.toFixed(0)})`);
      } catch (_) {}
    }

    _updatePolynomial() {
      if (this.poly && typeof this.poly.updateCoefficients === 'function') {
        this.poly.updateCoefficients();
        if (this.uiHooks && typeof this.uiHooks.onPolynomialChange === 'function') {
          this.uiHooks.onPolynomialChange(this.poly.coefficients);
        }
      }
    }

    requestPolynomialUpdate() {
      this._polyDirty = true;
    }

    // Cursor world positions per pane for readouts
    setCursor(pane, world) {
      if (pane === 'complex') this._cursorComplex = world;
      else if (pane === 'real') this._cursorReal = world;
    }
  }

  // Expose bundle under a single namespace
  window.FunctionViz = { VisualizationEngine, PolynomialCalculator, ComplexPlaneRenderer, RealGraphRenderer, EventManager, AnimationManager, setupCanvas, getCanvasCSSSize };
})();
