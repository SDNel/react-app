// Minimal Panel Manager for the lab: register panels, show/hide, apply visibility lists.

export class PanelManager {
  constructor() { this.panels = new Map(); }

  register(id, el) {
    if (!id || !el) return;
    this.panels.set(id, { id, el, visible: !el.classList.contains('hidden') });
  }

  show(id) {
    const p = this.panels.get(id); if (!p) return;
    p.visible = true; p.el.classList.remove('hidden');
    this._updateGutter();
  }

  hide(id) {
    const p = this.panels.get(id); if (!p) return;
    p.visible = false; p.el.classList.add('hidden');
    this._updateGutter();
  }

  toggle(id) {
    const p = this.panels.get(id); if (!p) return;
    p.visible ? this.hide(id) : this.show(id);
  }

  getVisible() {
    const out = [];
    for (const [id, p] of this.panels) if (p.visible) out.push(id);
    return out;
  }

  applyVisibility(list = []) {
    const want = new Set(list);
    for (const [id, p] of this.panels) {
      if (want.has(id)) this.show(id); else this.hide(id);
    }
  }

  // Hide gutter if a side is fully hidden
  _updateGutter() {
    const gutter = document.getElementById('splitGutter');
    if (!gutter) return;
    const leftVisible  = this.panels.get('complex')?.visible !== false;
    const rightVisible = this.panels.get('real')?.visible    !== false;
    gutter.style.display = (leftVisible && rightVisible) ? 'block' : 'none';
  }
}

// Auto init & wiring for the two default panels (Complex, Real)
function initPanelManager() {
  const pm = new PanelManager();
  const cxWrap = document.getElementById('panel-cx');
  const rxWrap = document.getElementById('panel-rx');

  pm.register('complex', cxWrap);
  pm.register('real',    rxWrap);

  // Toolbar checkboxes
  const chkC = document.getElementById('toggleComplex');
  const chkR = document.getElementById('toggleReal');

  if (chkC) chkC.onchange = () => pm[chkC.checked ? 'show' : 'hide']('complex');
  if (chkR) chkR.onchange = () => pm[chkR.checked ? 'show' : 'hide']('real');

  // Expose
  window.__lab = window.__lab || {};
  window.__lab.panelManager = pm;
  pm._updateGutter();

  return pm;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPanelManager, { once: true });
} else {
  initPanelManager();
}

// Apply visibility from workspace loads
document.addEventListener('lab:workspaceLoaded', (e) => {
  const ws = e.detail || {};
  const pm = window.__lab?.panelManager;
  if (!pm) return;
  if (Array.isArray(ws.visiblePanels)) {
    // Set checkbox UI to match, then apply
    const chkC = document.getElementById('toggleComplex');
    const chkR = document.getElementById('toggleReal');
    if (chkC) chkC.checked = ws.visiblePanels.includes('complex');
    if (chkR) chkR.checked = ws.visiblePanels.includes('real');
    pm.applyVisibility(ws.visiblePanels);
  }
});
