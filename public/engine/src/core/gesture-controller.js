// Controller-only build for FunctionVisualizer (Phase 3)
// Requires model & operations from src/core/model-and-operations.js to be loaded first.
// Do not redeclare RealCluster/ConjugatePairCluster/ClusterRegistry/ClusterOperations/Tolerances/AxisSnap here.

// Node compatibility: when running tests via require(), model globals are not
// on the global object. Provide local aliases without re-declaring globals so
// browser builds remain unaffected.
let RC, CPC, TL, AS;
(function initAliases(){
    try { if (typeof RealCluster !== 'undefined') RC = RealCluster; } catch(_) {}
    try { if (typeof ConjugatePairCluster !== 'undefined') CPC = ConjugatePairCluster; } catch(_) {}
    try { if (typeof Tolerances !== 'undefined') TL = Tolerances; } catch(_) {}
    try { if (typeof AxisSnap !== 'undefined') AS = AxisSnap; } catch(_) {}
    if ((typeof module !== 'undefined' && module.exports) && (!RC || !CPC || !TL || !AS)) {
        try {
            const core = require('./model-and-operations.js');
            RC = RC || core.RealCluster;
            CPC = CPC || core.ConjugatePairCluster;
            TL = TL || core.Tolerances;
            AS = AS || core.AxisSnap;
        } catch(_) {}
    }
})();

// ============================================================================
// PHASE 3: Gesture Controller Implementation (WITH ALL FIXES)
// ============================================================================

/**
 * Drag modes from Section 4.3 of v5.0 specification
 */
const DragMode = {
    NONE: 'none',
    REGULAR: 'regular',
    PEEL: 'peel',
    PAIR_LIFT: 'pair_lift'
};

/**
 * Drag state tracking for the entire drag lifecycle
 */
class DragState {
    constructor() {
        this.reset();
    }

    reset() {
        // Core state
        this.isDragging = false;
        this.mode = DragMode.NONE;
        this.modeLocked = false;

        // Cluster being dragged
        this.cluster = null;
        this.originalCluster = null;
        this.originalCenter = null;  // FIX C5: Store original center

        // Position tracking
        this.startScreenPos = { x: 0, y: 0 };
        this.currentScreenPos = { x: 0, y: 0 };
        this.startWorldPos = { x: 0, y: 0 };
        this.currentWorldPos = { x: 0, y: 0 };

        // Deltas
        this.deltaScreen = { x: 0, y: 0 };
        this.deltaWorld = { x: 0, y: 0 };

        // For CPC: which half was clicked
        this.controlHalf = null;

        // Visual state
        this.wouldSnapToAxis = false;
        this.mergeTarget = null;
        this.mergeTargetId = null;
        this.previewCluster = null;

        // Operation data
        this.operationData = {};
    }

    getTotalPixelDisplacement() {
        return Math.sqrt(this.deltaScreen.x ** 2 + this.deltaScreen.y ** 2);
    }
}

/**
 * Main Gesture Controller
 * Implements complete drag lifecycle from Section 8 of v5.0 specification
 */
class GestureController {
    constructor(registry, operations, visualizer = null) {
        if (!registry) throw new Error('Registry required');
        if (!operations) throw new Error('Operations required');

        this.registry = registry;
        this.operations = operations;
        this.visualizer = visualizer;

        // Drag state
        this.dragState = new DragState();

        // Undo/Redo stacks
        this.undoStack = [];
        this.redoStack = [];
        this.maxUndoSize = 50;
        this.currentUndoFrame = null;

        // Visual feedback callbacks
        this.callbacks = {
            onDragStart: null,
            onDragUpdate: null,
            onDragEnd: null,
            onPreviewUpdate: null,
            onModeChange: null,
            onAxisSnapChange: null,
            onMergeTargetChange: null,
            onError: null
        };

        // Pixel scale (zoom level) — legacy default used for complex pane
        this.pixelScale = 50;

        // Viewport offset for panning support — legacy default used for complex pane
        this.viewportOffset = { x: 0, y: 0 };

        // Per‑pane viewports (controller remains the sole authority)
        this._view = {
            complex: { pixelScale: this.pixelScale, viewportOffset: { x: 0, y: 0 } },
            real:    { pixelScale: this.pixelScale, viewportOffset: { x: 0, y: 0 } }
        };

        // Viewport bounds (for Section 9.2)
        this.viewportBounds = null;

        // Stable preview ID
        this.previewId = 'preview_cluster';

        // Selection tracking for keyboard nudge and inspector
        this.selectedClusterId = null;
        this.selection = [];

        // Optional tick snapping (math-only)
        this.ticks = { enabled: false, xStep: 0, yStep: 0, offsetX: 0, offsetY: 0 };
    }


    // ---- Viewport API ----
    setViewportOffset(x, y) { this.viewportOffset = { x, y }; this._view.complex.viewportOffset = { x, y }; this._view.real.viewportOffset = { x, y }; }
    setViewportBounds(minX, minY, maxX, maxY) { this.viewportBounds = { minX, minY, maxX, maxY }; }
    setPixelScale(scale) {
        this.pixelScale = scale; this._view.complex.pixelScale = scale; this._view.real.pixelScale = scale; if (this.operations && this.operations.setPixelScale) this.operations.setPixelScale(scale);
    }

    // Pane‑specific viewport API (new)
    getPixelScale(pane = 'complex') { return (pane === 'real') ? this._view.real.pixelScale : this._view.complex.pixelScale; }
    getViewportOffset(pane = 'complex') { return (pane === 'real') ? this._view.real.viewportOffset : this._view.complex.viewportOffset; }
    setPixelScaleFor(pane = 'complex', scale = 50) {
        if (pane === 'real') this._view.real.pixelScale = scale; else { this._view.complex.pixelScale = scale; this.pixelScale = scale; if (this.operations && this.operations.setPixelScale) this.operations.setPixelScale(scale); }
    }
    setViewportOffsetFor(pane = 'complex', x = 0, y = 0) {
        if (pane === 'real') this._view.real.viewportOffset = { x, y }; else { this._view.complex.viewportOffset = { x, y }; this.viewportOffset = { x, y }; }
    }
    setCallback(name, fn) { this.callbacks[name] = fn; }
    setSelectedClusterId(id) {
        const normalized = id || null;
        this.selectedClusterId = normalized;
        this.selection = normalized ? [normalized] : [];
    }
    setSelection(ids) {
        if (!Array.isArray(ids)) { this.selection = []; this.selectedClusterId = null; return; }
        const arr = ids.filter(x => typeof x === 'string' && x);
        this.selection = arr.slice();
        this.selectedClusterId = this.selection.length ? this.selection[0] : null;
    }
    getSelection() { return this.selection.slice(); }

    // ---- Tick snapping API (T1) ----
    enableTicks({ xStep, yStep, offsetX = 0, offsetY = 0 } = {}) {
        this.ticks.enabled = true;
        this.ticks.xStep = typeof xStep === 'number' && xStep > 0 ? xStep : 0;
        this.ticks.yStep = typeof yStep === 'number' && yStep > 0 ? yStep : 0;
        this.ticks.offsetX = typeof offsetX === 'number' ? offsetX : 0;
        this.ticks.offsetY = typeof offsetY === 'number' ? offsetY : 0;
    }
    disableTicks() {
        this.ticks.enabled = false;
    }

    _snapToTicksX(val) {
        if (!this.ticks.enabled || !this.ticks.xStep || !(this.ticks.xStep > 0)) return val;
        const { xStep, offsetX } = this.ticks;
        return Math.round((val - offsetX) / xStep) * xStep + offsetX;
    }
    _snapToTicksY(val) {
        if (!this.ticks.enabled || !this.ticks.yStep || !(this.ticks.yStep > 0)) return val;
        const { yStep, offsetY } = this.ticks;
        return Math.round((val - offsetY) / yStep) * yStep + offsetY;
    }

    /**
     * Nudge currently selected cluster by world delta and commit immediately.
     * Accepts optional { commit=true, origin='nudge' }.
     */
    nudgeSelected(dxWorld = 0, dyWorld = 0, opts = {}) {
        const commit = opts.commit !== false; // default true
        const origin = opts.origin || 'nudge';
        const id = this.selectedClusterId;
        if (!id) return false;
        const cluster = this.registry.getCluster ? this.registry.getCluster(id) : null;
        if (!cluster) return false;

        this.beginUndoOperation();
        this.registry.beginBatch(origin);
        try {
            if (cluster.type === 'real') {
                if (dxWorld) cluster.x += dxWorld;
                // ignore dy for real
                this.registry.emitChange({ reason: 'update', id: cluster.id, origin });
            } else if (cluster.type === 'conjugate') {
                if (dxWorld) cluster.real += dxWorld;
                if (dyWorld) {
                    const next = Math.abs(cluster.imag + dyWorld);
                    const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                    cluster.imag = Math.max(minWorld, next);
                }
                this.registry.emitChange({ reason: 'update', id: cluster.id, origin });
            }
        } finally {
            this.registry.endBatch(origin);
            if (commit) this.commitUndoOperation(); else this.commitUndoOperation();
        }
        return true;
    }

    /**
     * Apply numeric edits to the current selection. partial may have { x?, a?, b? }.
     * Edits are applied per-type: RC uses x; CPC uses a->real, b->imag (clamped > 0).
     * Emits a single batched change with origin 'inspector' (unless overridden).
     */
    applyEdits(partial = {}, origin = 'inspector') {
        const targets = this.selection && this.selection.length ? this.selection : (this.selectedClusterId ? [this.selectedClusterId] : []);
        if (!targets.length) return false;
        this.beginUndoOperation();
        this.registry.beginBatch(origin);
        try {
            for (const id of targets) {
                const c = this.registry.getCluster ? this.registry.getCluster(id) : null;
                if (!c) continue;
                if (c.type === 'real') {
                    if (typeof partial.x === 'number' && isFinite(partial.x)) {
                        c.x = partial.x;
                        this.registry.emitChange({ reason: 'update', id, origin });
                    }
                } else if (c.type === 'conjugate') {
                    let changed = false;
                    if (typeof partial.a === 'number' && isFinite(partial.a)) { c.real = partial.a; changed = true; }
                    if (typeof partial.b === 'number' && isFinite(partial.b)) {
                        const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                        const bpos = Math.abs(partial.b);
                        c.imag = Math.max(minWorld, bpos);
                        changed = true;
                    }
                    if (changed) this.registry.emitChange({ reason: 'update', id, origin });
                }
            }
        } finally {
            this.registry.endBatch(origin);
            this.commitUndoOperation();
        }
        return true;
    }

    screenToWorld(screenX, screenY) { // legacy: complex pane
        const v = this._view.complex; return { x: (screenX - v.viewportOffset.x) / v.pixelScale, y: -(screenY - v.viewportOffset.y) / v.pixelScale };
    }
    worldToScreen(worldX, worldY) { // legacy: complex pane
        const v = this._view.complex; return { x: worldX * v.pixelScale + v.viewportOffset.x, y: -worldY * v.pixelScale + v.viewportOffset.y };
    }
    screenToWorldFor(pane, screenX, screenY) {
        const v = (pane === 'real') ? this._view.real : this._view.complex;
        return { x: (screenX - v.viewportOffset.x) / v.pixelScale, y: -(screenY - v.viewportOffset.y) / v.pixelScale };
    }
    worldToScreenFor(pane, worldX, worldY) {
        const v = (pane === 'real') ? this._view.real : this._view.complex;
        return { x: worldX * v.pixelScale + v.viewportOffset.x, y: -worldY * v.pixelScale + v.viewportOffset.y };
    }
    screenToWorldReal(x,y){ return this.screenToWorldFor('real', x, y); }
    worldToScreenReal(x,y){ return this.worldToScreenFor('real', x, y); }
    screenToWorldComplex(x,y){ return this.screenToWorldFor('complex', x, y); }
    worldToScreenComplex(x,y){ return this.worldToScreenFor('complex', x, y); }

    /**
     * Auto-fit viewport to include all clusters with screen padding.
     * paddingPx: number of CSS pixels margin around content (default 40)
     * canvasSize: { width, height } in CSS pixels; if omitted, uses 800x600 fallback.
     */
    autoFit(paddingPx = 40, canvasSize = { width: 800, height: 600 }) {
        if (!this.registry || this.registry.clusters.size === 0) return;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const c of this.registry.clusters.values()) {
            if (c.type === 'real') {
                minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
                minY = Math.min(minY, 0);   maxY = Math.max(maxY, 0);
            } else {
                minX = Math.min(minX, c.real); maxX = Math.max(maxX, c.real);
                minY = Math.min(minY, -c.imag); maxY = Math.max(maxY, c.imag);
            }
        }
        if (!isFinite(minX) || !isFinite(minY)) return;
        const wWorld = Math.max(1e-6, maxX - minX);
        const hWorld = Math.max(1e-6, maxY - minY);
        const pad = Math.max(0, paddingPx);
        const W = Math.max(1, canvasSize.width || 800) - pad * 2;
        const H = Math.max(1, canvasSize.height || 600) - pad * 2;
        const scaleX = W / wWorld;
        const scaleY = H / hWorld;
        const newScale = Math.min(scaleX, scaleY);
        // Keep reasonable bounds
        const clampedScale = Math.max(1e-3, Math.min(1e6, newScale));
        this.setPixelScale(clampedScale);

        // Center world bbox inside canvas
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const centerScreenX = (canvasSize.width || 800) / 2;
        const centerScreenY = (canvasSize.height || 600) / 2;
        this.setViewportOffset(centerScreenX - cx * this.pixelScale, centerScreenY + cy * this.pixelScale);
    }

    // ---- Drag lifecycle ----
    handleMouseDown(screenX, screenY, shiftKey = false, ctrlKey = false) {
        if (typeof screenX !== 'number' || typeof screenY !== 'number') return false;

        // Pre-drag canonicalization
        if (this.operations && this.operations.canonicalizeBeforeDrag) {
            this.operations.canonicalizeBeforeDrag(this.pixelScale);
        }

        const worldPos = this.screenToWorld(screenX, screenY);
        const candidates = this.findClustersAtPoint(worldPos, TL.pixels.selection);
        if (candidates.length === 0) return false;
        const selected = this.selectBestCandidate(candidates, worldPos);
        if (!selected) return false;

        this.dragState.reset();
        this.dragState.isDragging = true;
        this.dragState.cluster = selected.cluster;
        this.selectedClusterId = selected.cluster.id;
        this.dragState.originalCluster = this.cloneCluster(selected.cluster);
        this.dragState.originalCenter = selected.cluster.type === 'real'
            ? { x: selected.cluster.x, y: 0 }
            : { x: selected.cluster.real, y: selected.clickedHalf === 'upper' ? selected.cluster.imag : -selected.cluster.imag };

        this.dragState.startScreenPos = { x: screenX, y: screenY };
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.startWorldPos = worldPos;
        this.dragState.currentWorldPos = worldPos;
        if (selected.cluster.type === 'conjugate') this.dragState.controlHalf = selected.clickedHalf;
        this.dragState.operationData.shiftKey = shiftKey;
        this.dragState.operationData.ctrlKey = ctrlKey;

        if (!shiftKey) { this.dragState.mode = DragMode.REGULAR; this.dragState.modeLocked = true; }
        if (this.callbacks.onDragStart) this.callbacks.onDragStart(this.dragState);
        return true;
    }

    handleMouseMove(screenX, screenY) {
        if (!this.dragState.isDragging || !this.dragState.cluster) return;
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.currentWorldPos = this.screenToWorld(screenX, screenY);
        this.dragState.deltaScreen = { x: screenX - this.dragState.startScreenPos.x, y: screenY - this.dragState.startScreenPos.y };
        this.dragState.deltaWorld = { x: this.dragState.currentWorldPos.x - this.dragState.startWorldPos.x, y: this.dragState.currentWorldPos.y - this.dragState.startWorldPos.y };

        this.applyViewportConstraints();
        if (!this.dragState.modeLocked && this.dragState.operationData.shiftKey) this.updateDragMode();
        this.applyDragConstraints();
        this.updatePreview();
        this.checkProximity();
        if (this.callbacks.onDragUpdate) this.callbacks.onDragUpdate(this.dragState);
    }

    handleMouseUp() {
        if (!this.dragState.isDragging || !this.dragState.cluster) return;
        const shouldCommit = this.checkCommitment();
        if (shouldCommit) {
            this.beginUndoOperation();
            try {
                if (this.dragState.cluster.type === 'conjugate' && this.dragState.mode === DragMode.REGULAR) {
                    const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
                    const pixelDistance = currentImag * this.pixelScale;
                    if (pixelDistance < AS.enter) this.performAxisSnap();
                }
                if (this.dragState.mode === DragMode.PAIR_LIFT) this.performPairLift();
                if (this.dragState.mode === DragMode.PEEL) this.completePeel();
                if (this.dragState.mode === DragMode.REGULAR) this.completeRegularMove();
                this.performMerges();
                if (this.operations && this.operations.canonicalizeBeforeDrag) this.operations.canonicalizeBeforeDrag(this.pixelScale);
                this.commitUndoOperation();
            } catch (e) {
                this.rollbackUndoOperation();
                if (this.callbacks.onError) this.callbacks.onError(e.message);
            }
        } else {
            this.revertPreview();
        }

        if (this.callbacks.onDragEnd) this.callbacks.onDragEnd(this.dragState, shouldCommit);
        this.dragState.reset();
    }

    // ---- Helpers (selection, constraints, preview, merges) ----
    // Toggle Alt-snap during drag
    setAltSnapActive(active) {
        if (this.dragState && this.dragState.isDragging) {
            this.dragState.operationData.ctrlKey = !!active;
        }
    }

    _niceStep(targetWorldPerTick) {
        const pow10 = Math.pow(10, Math.floor(Math.log10(targetWorldPerTick)));
        const cands = [1, 2, 5, 10].map(m => m * pow10);
        let best = cands[0], bd = Math.abs(cands[0] - targetWorldPerTick);
        for (const v of cands) { const d = Math.abs(v - targetWorldPerTick); if (d < bd) { best = v; bd = d; } }
        return best;
    }

    _snapValue(val) {
        const step = this._niceStep(80 / this.pixelScale);
        return Math.round(val / step) * step;
    }
    findClustersAtPoint(worldPos, pixelTolerance) {
        const candidates = [];
        const worldTolerance = pixelTolerance / this.pixelScale;
        for (const cluster of this.registry.clusters.values()) {
            if (cluster.type === 'real') {
                const dist = Math.hypot(cluster.x - worldPos.x, worldPos.y - 0);
                if (dist < worldTolerance) candidates.push({ cluster, distance: dist * this.pixelScale, clickedHalf: null });
            } else {
                const upperDist = Math.hypot(cluster.real - worldPos.x, cluster.imag - worldPos.y);
                const lowerDist = Math.hypot(cluster.real - worldPos.x, -cluster.imag - worldPos.y);
                if (upperDist < worldTolerance) candidates.push({ cluster, distance: upperDist * this.pixelScale, clickedHalf: 'upper' });
                if (lowerDist < worldTolerance) candidates.push({ cluster, distance: lowerDist * this.pixelScale, clickedHalf: 'lower' });
            }
        }
        return candidates;
    }

    selectBestCandidate(candidates) {
        if (candidates.length === 0) return null;
        candidates.sort((a, b) => {
            if (Math.abs(a.distance - b.distance) > 0.1) return a.distance - b.distance;
            const multA = a.cluster.type === 'real' ? a.cluster.multiplicity : 2 * a.cluster.pairs;
            const multB = b.cluster.type === 'real' ? b.cluster.multiplicity : 2 * b.cluster.pairs;
            if (multA !== multB) return multB - multA;
            return a.cluster.id.localeCompare(b.cluster.id);
        });
        return candidates[0];
    }

    applyViewportConstraints() {
        if (!this.viewportBounds) return;
        const b = this.viewportBounds; const c = this.dragState.cluster;
        const soft = 10 / this.pixelScale; const hard = 5 / this.pixelScale;
        const desiredX = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
        const desiredY = this.dragState.originalCenter.y + this.dragState.deltaWorld.y;
        let finalX = desiredX, finalY = desiredY;
        if (desiredX < b.minX + soft) finalX = desiredX + (b.minX + soft - desiredX) * 0.7;
        if (desiredX > b.maxX - soft) finalX = desiredX - (desiredX - (b.maxX - soft)) * 0.7;
        if (c.type === 'conjugate') {
            const absY = Math.abs(desiredY);
            if (absY > b.maxY - soft) {
                const overshoot = absY - (b.maxY - soft);
                const sign = desiredY > 0 ? 1 : -1;
                finalY = sign * (absY - overshoot * 0.7);
            }
        }
        finalX = Math.max(b.minX - hard, Math.min(b.maxX + hard, finalX));
        if (c.type === 'conjugate') {
            const maxY = b.maxY + hard;
            if (Math.abs(finalY) > maxY) finalY = Math.sign(finalY) * maxY;
        }
        this.dragState.deltaWorld.x = finalX - this.dragState.originalCenter.x;
        this.dragState.deltaWorld.y = finalY - this.dragState.originalCenter.y;
        this.dragState.currentWorldPos = { x: this.dragState.startWorldPos.x + this.dragState.deltaWorld.x, y: this.dragState.startWorldPos.y + this.dragState.deltaWorld.y };
    }

    updateDragMode() {
        if (this.dragState.modeLocked || !this.dragState.cluster) return;
        const cluster = this.dragState.cluster;
        const absX = Math.abs(this.dragState.deltaScreen.x);
        const absY = Math.abs(this.dragState.deltaScreen.y);
        if (cluster.type === 'conjugate' && cluster.pairs >= 2) {
            const total = Math.hypot(absX, absY);
            if (total >= TL.pixels.peelMin) { this.dragState.mode = DragMode.PEEL; this.dragState.modeLocked = true; if (this.callbacks.onModeChange) this.callbacks.onModeChange(DragMode.PEEL); }
            return;
        }
        if (cluster.type === 'real' && cluster.multiplicity >= 2) {
            const liftCrossed = absY >= TL.pixels.pairLiftMin;
            const peelCrossed = absX >= TL.pixels.peelMin;
            if (!liftCrossed && !peelCrossed) return;
            let newMode = DragMode.NONE;
            if (liftCrossed && peelCrossed) {
                const liftRatio = absY / TL.pixels.pairLiftMin;
                const peelRatio = absX / TL.pixels.peelMin;
                newMode = liftRatio > peelRatio ? DragMode.PAIR_LIFT : DragMode.PEEL;
            } else newMode = liftCrossed ? DragMode.PAIR_LIFT : DragMode.PEEL;
            this.dragState.mode = newMode; this.dragState.modeLocked = true; if (this.callbacks.onModeChange) this.callbacks.onModeChange(newMode);
        }
    }

    applyDragConstraints() {
        // Real clusters move horizontally in REGULAR mode
        const c = this.dragState.cluster; if (!c) return;
        if (this.dragState.mode === DragMode.REGULAR && c.type === 'real') {
            this.dragState.deltaWorld.y = 0;
        }
    }

    updatePreview() {
        const cluster = this.dragState.cluster; if (!cluster) return;
        const mode = this.dragState.mode; this.dragState.previewCluster = null;
        if (mode === DragMode.REGULAR) {
            if (cluster.type === 'real') {
                let x = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
                if (this.dragState.operationData.ctrlKey) x = this._snapValue(x);
                // Tick preview snap (visual only)
                x = this._snapToTicksX(x);
                this.dragState.previewCluster = new RC(this.previewId, x, cluster.multiplicity);
            } else {
                let real = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
                let imag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
                if (this.dragState.operationData.ctrlKey) { real = this._snapValue(real); imag = Math.abs(this._snapValue(imag)); }
                // Tick preview snap (visual only)
                real = this._snapToTicksX(real);
                imag = Math.abs(this._snapToTicksY(imag));
                if (imag <= 0) {
                    const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                    imag = minWorld;
                }
                this.dragState.previewCluster = new CPC(this.previewId, real, imag, cluster.pairs);
            }
        } else if (mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                let x = this.dragState.currentWorldPos.x;
                if (this.dragState.operationData.ctrlKey) x = this._snapValue(x);
                x = this._snapToTicksX(x);
                this.dragState.previewCluster = new RC(this.previewId, x, 1);
            } else {
                let real = this.dragState.currentWorldPos.x;
                let imag = Math.abs(this.dragState.currentWorldPos.y);
                if (this.dragState.operationData.ctrlKey) { real = this._snapValue(real); imag = Math.abs(this._snapValue(imag)); }
                real = this._snapToTicksX(real);
                imag = Math.abs(this._snapToTicksY(imag));
                if (imag <= 0) {
                    const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                    imag = minWorld;
                }
                this.dragState.previewCluster = new CPC(this.previewId, real, imag, 1);
            }
        } else if (mode === DragMode.PAIR_LIFT) {
            const absImag = Math.abs(this.dragState.deltaWorld.y);
            const minImag = TL.pixels.pairLiftMin / this.pixelScale;
            if (absImag >= minImag) {
                let imag = absImag;
                imag = Math.abs(this._snapToTicksY(imag));
                if (imag <= 0) {
                    const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                    imag = minWorld;
                }
                this.dragState.previewCluster = new CPC(this.previewId, cluster.x, imag, 1);
            }
        }
        if (this.callbacks.onPreviewUpdate) this.callbacks.onPreviewUpdate(this.dragState.previewCluster);
    }

    checkProximity() {
        const cluster = this.dragState.cluster; if (!cluster) return;
        if (cluster.type === 'conjugate' && this.dragState.mode === DragMode.REGULAR) {
            const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
            const pixelDistance = currentImag * this.pixelScale;
            const wasSnapped = this.dragState.wouldSnapToAxis;
            if (!wasSnapped && pixelDistance < AS.enter) { this.dragState.wouldSnapToAxis = true; if (this.callbacks.onAxisSnapChange) this.callbacks.onAxisSnapChange(true); }
            else if (wasSnapped && pixelDistance > AS.exit) { this.dragState.wouldSnapToAxis = false; if (this.callbacks.onAxisSnapChange) this.callbacks.onAxisSnapChange(false); }
        }

        if ((this.dragState.mode === DragMode.REGULAR || this.dragState.mode === DragMode.PEEL || this.dragState.mode === DragMode.PAIR_LIFT) && this.dragState.previewCluster) {
            const preview = this.dragState.previewCluster;
            const targets = Array.from(this.registry.clusters.values()).filter(c => this.dragState.mode === DragMode.PEEL ? true : c.id !== cluster.id);
            const mergeCandidate = this.operations.resolveCollisions(preview, targets, this.pixelScale);
            const newMergeId = mergeCandidate ? mergeCandidate.cluster.id : null;
            if (newMergeId !== this.dragState.mergeTargetId) {
                this.dragState.mergeTarget = mergeCandidate;
                this.dragState.mergeTargetId = newMergeId;
                if (this.callbacks.onMergeTargetChange) this.callbacks.onMergeTargetChange(mergeCandidate);
            }
        }
    }

    checkCommitment() {
        const mode = this.dragState.mode; const total = this.dragState.getTotalPixelDisplacement();
        if (mode === DragMode.PEEL) return total >= TL.pixels.peelMin;
        if (mode === DragMode.PAIR_LIFT) return Math.abs(this.dragState.deltaScreen.y) >= TL.pixels.pairLiftMin;
        if (mode === DragMode.REGULAR) return total >= TL.pixels.minMove;
        return false;
    }

    performAxisSnap() {
        const cluster = this.dragState.cluster; if (cluster.type !== 'conjugate') return;
        const result = this.operations.landPair(cluster, this.pixelScale);
        if (result && result.resultCluster) this.dragState.cluster = result.resultCluster;
    }
    performPairLift() {
        const cluster = this.dragState.cluster; if (cluster.type !== 'real' || cluster.multiplicity < 2) return;
        let deltaY = this.dragState.deltaWorld.y;
        if (this.ticks.enabled) {
            const snapped = Math.abs(this._snapToTicksY(Math.abs(deltaY)));
            const sign = deltaY >= 0 ? 1 : -1;
            deltaY = sign * snapped;
        }
        const result = this.operations.liftPair(cluster, deltaY);
        this.dragState.cluster = result.newCPC; this.dragState.operationData.liftResult = result;
    }
    completePeel() {
        const cluster = this.dragState.cluster; const target = this.dragState.currentWorldPos;
        if (cluster.type === 'real') {
            let x = target.x; if (this.dragState.operationData.ctrlKey) x = this._snapValue(x);
            if (this.ticks.enabled) x = this._snapToTicksX(x);
            const r = this.operations.peelReal(cluster, x);
            this.dragState.cluster = r.peeledCluster;
        } else {
            // Ensure imag > 0 to respect CPC invariant on commit
            let real = target.x; let imag = Math.abs(target.y);
            if (this.dragState.operationData.ctrlKey) { real = this._snapValue(real); imag = Math.abs(this._snapValue(imag)); }
            if (this.ticks.enabled) { real = this._snapToTicksX(real); imag = Math.abs(this._snapToTicksY(imag)); }
            if (imag <= 0) {
                const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                imag = minWorld;
            }
            const r = this.operations.peelConjugatePair(cluster, real, imag);
            this.dragState.cluster = r.peeledCluster;
        }
    }
    completeRegularMove() {
        const cluster = this.dragState.cluster;
        if (cluster.type === 'real') {
            let x = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
            if (this.dragState.operationData.ctrlKey) x = this._snapValue(x);
            if (this.ticks.enabled) x = this._snapToTicksX(x);
            cluster.x = x;
        } else {
            let real = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
            let imag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
            if (this.dragState.operationData.ctrlKey) { real = this._snapValue(real); imag = Math.abs(this._snapValue(imag)); }
            if (this.ticks.enabled) { real = this._snapToTicksX(real); imag = Math.abs(this._snapToTicksY(imag)); }
            if (imag <= 0) {
                const minWorld = Math.max(1 / this.pixelScale, (AS.enter / this.pixelScale) * 0.5);
                imag = minWorld;
            }
            cluster.real = real; cluster.imag = imag;
        }
    }
    performMerges() {
        if (!this.dragState.mergeTarget) return;
        const moving = this.dragState.cluster; const target = this.dragState.mergeTarget.cluster;
        if (moving.type === 'real' && target.type === 'real') this.dragState.cluster = this.operations.mergeRealClusters(moving, target);
        else if (moving.type === 'conjugate' && target.type === 'conjugate') this.dragState.cluster = this.operations.mergeConjugatePairs(moving, target);
    }

    revertPreview() {
        if (!this.dragState.originalCluster || !this.dragState.cluster) return;
        const original = this.dragState.originalCluster; const current = this.dragState.cluster;
        if (current.type === 'real') { current.x = original.x; current.multiplicity = original.multiplicity; }
        else { current.real = original.real; current.imag = original.imag; current.pairs = original.pairs; }
    }

    cloneCluster(cluster) { return cluster ? cluster.clone() : null; }

    beginUndoOperation() {
        this.currentUndoFrame = { timestamp: Date.now(), clusters: new Map(), operations: [] };
        for (const [id, cluster] of this.registry.clusters) this.currentUndoFrame.clusters.set(id, this.cloneCluster(cluster));
    }
    commitUndoOperation() {
        if (this.currentUndoFrame) {
            this.undoStack.push(this.currentUndoFrame);
            if (this.undoStack.length > this.maxUndoSize) this.undoStack.shift();
            // New history branch — clear redo stack
            this.redoStack = [];
            this.currentUndoFrame = null;
        }
    }
    rollbackUndoOperation() {
        if (!this.currentUndoFrame) return;
        this.registry.clear();
        for (const [id, cluster] of this.currentUndoFrame.clusters) this.registry.clusters.set(id, this.cloneCluster(cluster));
        this.currentUndoFrame = null;
    }
    undo() {
        if (this.undoStack.length === 0) return false;
        // Prepare redo snapshot
        const current = { timestamp: Date.now(), clusters: new Map(), operations: [] };
        for (const [id, cluster] of this.registry.clusters) current.clusters.set(id, this.cloneCluster(cluster));
        if (!this.redoStack) this.redoStack = [];
        this.redoStack.push(current);

        const frame = this.undoStack.pop();
        this.registry.beginBatch('undo');
        try {
            this.registry.clear();
            for (const [id, cluster] of frame.clusters) {
                this.registry.addCluster(this.cloneCluster(cluster));
            }
        } finally {
            this.registry.endBatch('undo');
        }
        return true;
    }

    redo() {
        if (!this.redoStack || this.redoStack.length === 0) return false;
        const current = { timestamp: Date.now(), clusters: new Map(), operations: [] };
        for (const [id, cluster] of this.registry.clusters) current.clusters.set(id, this.cloneCluster(cluster));
        this.undoStack.push(current);

        const frame = this.redoStack.pop();
        this.registry.beginBatch('redo');
        try {
            this.registry.clear();
            for (const [id, cluster] of frame.clusters) {
                this.registry.addCluster(this.cloneCluster(cluster));
            }
        } finally {
            this.registry.endBatch('redo');
        }
        return true;
    }
    clearUndoHistory() { this.undoStack = []; }
    destroy() { this.dragState.reset(); this.undoStack = []; this.currentUndoFrame = null; for (const k in this.callbacks) this.callbacks[k] = null; }

    // History query helpers for UI
    hasUndo() { return this.undoStack && this.undoStack.length > 0; }
    hasRedo() { return this.redoStack && this.redoStack.length > 0; }
    getHistoryDepths() { return { undo: this.undoStack ? this.undoStack.length : 0, redo: this.redoStack ? this.redoStack.length : 0 }; }
}

// ============================================================================
// EXPORTS
// ============================================================================
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GestureController, DragMode, DragState };
}

// ============================================================================
// END OF PHASE 3 IMPLEMENTATION - ALL FIXES APPLIED
// ============================================================================
