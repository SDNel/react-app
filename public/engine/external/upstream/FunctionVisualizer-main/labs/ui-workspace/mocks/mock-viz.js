// labs/ui-workspace/mocks/mock-viz.js
export class VisualizationEngine {
  constructor(cxCanvas, rxCanvas, controller, registry, { performanceBudget = 100 } = {}) {
    this.cx = cxCanvas;
    this.rx = rxCanvas;
    this.controller = controller;
    this.registry = registry;
    this.performanceBudget = performanceBudget;

    // simple change listener
    this.registry.subscribe?.(() => { this.redraw(); });

    this.resize();
    this.redraw();
  }

  resize() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    for (const c of [this.cx, this.rx]) {
      const rect = c.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width  * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }

  redraw() {
    this._drawComplex();
    this._drawReal();
  }

  _clear(ctx, canvas) {
    ctx.save();
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.restore();
  }

  _drawAxes(ctx, canvas) {
    const midX = canvas.clientWidth / 2;
    const midY = canvas.clientHeight / 2;
    ctx.save();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY); ctx.lineTo(canvas.clientWidth, midY); // x-axis
    ctx.moveTo(midX, 0); ctx.lineTo(midX, canvas.clientHeight); // y-axis
    ctx.stroke();
    ctx.restore();
  }

  _dot(ctx, x, y, color = '#ff5252') {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawComplex() {
    const c = this.cx; if (!c) return;
    const ctx = c.getContext('2d');
    this._clear(ctx, c);
    this._drawAxes(ctx, c);

    const off = this.controller.viewportOffset;
    const ps  = this.controller.pixelScale;

    // draw real roots as red dots on real axis; complex pairs as cyan
    for (const x of this.registry.reals) {
      const sx = x * ps + off.x;
      const sy = off.y; // imag 0
      this._dot(ctx, sx, sy, '#ff5252');
    }
    for (const { a, b } of this.registry.pairs) {
      const ux = a * ps + off.x, uy = off.y - b * ps;
      const lx = a * ps + off.x, ly = off.y + b * ps;
      this._dot(ctx, ux, uy, '#00e5ff');
      this._dot(ctx, lx, ly, '#00e5ff');
    }
  }

  _drawReal() {
    const c = this.rx; if (!c) return;
    const ctx = c.getContext('2d');
    this._clear(ctx, c);
    this._drawAxes(ctx, c);

    const off = this.controller.viewportOffset;
    const ps  = this.controller.pixelScale;

    // mark real roots on the x-axis
    for (const x of this.registry.reals) {
      const sx = x * ps + off.x;
      const sy = off.y;
      this._dot(ctx, sx, sy, '#a0ff4d'); // green-ish for real pane
    }
  }
}
