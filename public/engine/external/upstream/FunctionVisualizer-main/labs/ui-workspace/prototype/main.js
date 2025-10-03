// Lab bootstrap: mocks + canvas viz + grid splitter
import { MockRegistry }        from '../mocks/mock-registry.js';
import { MockController }      from '../mocks/mock-controller.js';
import { VisualizationEngine } from '../mocks/mock-viz.js';

function applyWorkspace(ws) {
  const { controller, viz } = window.__lab || {};
  if (!controller || !viz || !ws) return;
  if (ws.viewport?.pixelScale) controller.setPixelScale(ws.viewport.pixelScale);
  if (ws.viewport?.viewportOffset) {
    const { x, y } = ws.viewport.viewportOffset; controller.setViewportOffset(x, y);
  }
  if (typeof ws.layout?.split === 'number') {
    document.querySelector('#app')?.style.setProperty('--split', `${ws.layout.split}%`);
  }
  viz?.resize?.();
}

function boot() {
  const cx = document.getElementById('cx');
  const rx = document.getElementById('rx');
  if (!cx || !rx) { console.error('Lab init: missing canvases', { href: location.href, hasCx: !!cx, hasRx: !!rx }); return; }

  const registry   = new MockRegistry();
  const controller = new MockController(50, { x: 400, y: 300 });
  const viz        = new VisualizationEngine(cx, rx, controller, registry, { performanceBudget: 100 });

  window.__lab = { registry, controller, viz };
  // seed
  registry.addReal?.(-2, 1, 'ui');
  registry.addReal?.( 2, 1, 'ui');
  registry.addPair?.(0, 1.2, 1, 'ui');

  window.addEventListener('resize', () => viz?.resize?.(), { passive: true });
  document.addEventListener('lab:workspaceLoaded', (ev) => applyWorkspace(ev.detail || {}), { passive: true });
  setupGridSplitter();
}

function setupGridSplitter() {
  const app      = document.getElementById('app');
  const splitter = document.getElementById('splitter');
  if (!app || !splitter) return;

  const state = { dragging:false, raf:0, leftPx:null, ratio:0.5, minPx:160 };
  const initWidth = app.clientWidth || 800; state.leftPx = Math.max(state.minPx, Math.min(initWidth - state.minPx, Math.round(initWidth * state.ratio)));
  applyGrid(app, state.leftPx);

  splitter.addEventListener('pointerdown', (e) => { e.preventDefault(); splitter.setPointerCapture(e.pointerId); state.dragging = true; document.body.classList.add('dragging'); });
  window.addEventListener('pointermove', (e) => {
    if (!state.dragging) return; e.preventDefault();
    const bounds = app.getBoundingClientRect(); let left = e.clientX - bounds.left;
    left = Math.max(state.minPx, Math.min(bounds.width - state.minPx, left));
    if (!state.raf) { state.raf = requestAnimationFrame(() => { state.raf = 0; state.leftPx = left; state.ratio = left/bounds.width; applyGrid(app, state.leftPx); }); }
  }, { passive:false });
  window.addEventListener('pointerup', (e) => { if (!state.dragging) return; splitter.releasePointerCapture(e.pointerId); state.dragging = false; document.body.classList.remove('dragging'); });

  splitter.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
    const bounds = app.getBoundingClientRect(); const step = Math.max(10, Math.round(bounds.width * 0.02));
    state.leftPx += (e.key === 'ArrowLeft' ? -step : step); state.leftPx = Math.max(state.minPx, Math.min(bounds.width - state.minPx, state.leftPx));
    applyGrid(app, state.leftPx);
  });
}

function applyGrid(app, leftPx) {
  const total = app.clientWidth || 800; const gutter = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--gutter')) || 10;
  const rightPx = Math.max(160, total - leftPx - gutter);
  app.style.gridTemplateColumns = `${leftPx}px ${gutter}px ${rightPx}px`;
}

window.addEventListener('DOMContentLoaded', boot);

