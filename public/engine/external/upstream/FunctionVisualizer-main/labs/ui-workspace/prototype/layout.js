// Draggable vertical split + workspace (cols ratio) apply/snapshot.

function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

function applyColsFromRatio(ratio) {
  const app = document.getElementById('splitApp');
  const gutterW = 8; // px, must match CSS
  if (!app) return;
  const rect = app.getBoundingClientRect();
  const leftPx = Math.round(rect.width * ratio);
  app.style.gridTemplateColumns = `${leftPx}px ${gutterW}px calc(100% - ${gutterW}px - ${leftPx}px)`;
}

function initSplitDrag() {
  const app    = document.getElementById('splitApp');
  const gutter = document.getElementById('splitGutter');
  if (!app || !gutter) return;

  let dragging = false;
  let startX   = 0;
  let startW   = 0;

  gutter.addEventListener('pointerdown', (ev) => {
    dragging = true;
    startX   = ev.clientX;
    startW   = app.getBoundingClientRect().width;
    gutter.setPointerCapture(ev.pointerId);
    document.body.style.userSelect = 'none';
  });

  window.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const dx   = ev.clientX - startX;
    const rect = app.getBoundingClientRect();
    const leftCurrent = parseInt(getComputedStyle(app).gridTemplateColumns.split(' ')[0], 10) || Math.round(rect.width * 0.5);
    const leftNew = clamp(leftCurrent + dx, Math.round(rect.width * 0.2), Math.round(rect.width * 0.8));
    const ratio  = leftNew / rect.width;
    applyColsFromRatio(ratio);
  });

  const end = () => {
    if (!dragging) return;
    dragging = false;
    document.body.style.userSelect = '';
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function applyWorkspaceLayout(wsLayout, visiblePanels) {
  // Default 50/50
  const ratio = Array.isArray(wsLayout?.cols) && wsLayout.cols.length === 2
    ? Number(wsLayout.cols[0])
    : 0.5;

  // If one side hidden, snap to full width
  const visible = new Set(Array.isArray(visiblePanels) ? visiblePanels : ['complex','real']);
  let r = ratio;
  if (visible.has('complex') && !visible.has('real')) r = 1;
  if (!visible.has('complex') && visible.has('real')) r = 0;
  r = clamp(r, 0, 1);
  applyColsFromRatio(r);
}

function getLayoutSnapshot() {
  const app  = document.getElementById('splitApp');
  if (!app) return { cols: [0.5, 0.5] };
  // Infer from gridTemplateColumns (left px / total)
  const rect   = app.getBoundingClientRect();
  const parts  = getComputedStyle(app).gridTemplateColumns.split(' ');
  const leftPx = parseInt(parts[0], 10) || Math.round(rect.width * 0.5);
  const ratio  = clamp(leftPx / rect.width, 0, 1);
  return { cols: [ratio, 1 - ratio] };
}

// Expose a tiny layout API for snapshotting
function exposeLayoutAPI() {
  window.__lab = window.__lab || {};
  window.__lab.layout = {
    getSnapshot: getLayoutSnapshot
  };
}

function onResizeReapply() {
  // Keep current ratio if we can infer it
  const snap = getLayoutSnapshot();
  applyWorkspaceLayout({ cols: [snap.cols[0], snap.cols[1]] }, window.__lab?.panelManager?.getVisible?.());
}

// Boot
function initLayout() {
  exposeLayoutAPI();
  initSplitDrag();
  // First paint 50/50
  applyColsFromRatio(0.5);
  // Re-apply on resize
  window.addEventListener('resize', onResizeReapply);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLayout, { once: true });
} else {
  initLayout();
}

// Respond to workspace loads
document.addEventListener('lab:workspaceLoaded', (e) => {
  const ws = e.detail || {};
  const visible = Array.isArray(ws.visiblePanels) ? ws.visiblePanels : window.__lab?.panelManager?.getVisible?.();
  applyWorkspaceLayout(ws.layout, visible);
});
