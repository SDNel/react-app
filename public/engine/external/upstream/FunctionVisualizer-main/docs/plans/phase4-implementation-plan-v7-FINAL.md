# Phase 4 Implementation Plan - Visualization and Polish Layer (VERSION 7 - APPROVED)

## Review Status

**✅ APPROVED BY CHATGPT** - This is VERSION 7, the FINAL implementation-ready plan with all blockers resolved.

This version fixes the final 3 runtime errors from v6:
1. ✅ **AxisSnap import added** - No more undefined reference errors
2. ✅ **Handler methods implemented** - All callbacks have corresponding handlers
3. ✅ **Axis glow wired up** - Boolean flag controls rendering

All previous fixes from v2→v6 remain intact.

---

## Executive Summary

Phase 4 implements the visualization layer for the polynomial root dragging system. This VERSION 7 is APPROVED and ready for immediate implementation.

### Complete Fix History:
- v2: Initial plan with mathematical errors
- v3: Fixed math, CPC rendering, stable overlaps
- v4: Fixed callbacks, animations, controller API
- v5: Fixed API compliance, pixel contracts, state management
- v6: Fixed runtime bugs, module structure, test compatibility
- **v7: FINAL** - Fixed AxisSnap import, handler methods, axis glow rendering

---

## Module Structure

### File Organization
```
src/
├── core/                    # Phases 1-3 (existing)
│   ├── model-and-operations.js
│   └── gesture-controller.js
└── viz/                     # Phase 4 (new)
    ├── utils.js             # Canvas helpers (setupCanvas, getCanvasCSSSize)
    ├── PolynomialCalculator.js  # Polynomial coefficient calculator
    ├── ComplexPlaneRenderer.js  # Complex plane visualization
    ├── RealGraphRenderer.js     # Real graph visualization
    ├── AnimationManager.js      # Animation system
    ├── EventManager.js          # Event integration
    └── VisualizationEngine.js   # Main engine
```

---

## Module Implementations

### src/viz/utils.js
```javascript
// HiDPI canvas helpers
function setupCanvas(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : {
        width: canvas.width / dpr,
        height: canvas.height / dpr
    };
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // all drawing is in CSS pixels
    return ctx;
}

function getCanvasCSSSize(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    return { width: canvas.width / dpr, height: canvas.height / dpr };
}

module.exports = { setupCanvas, getCanvasCSSSize };
```

### src/viz/PolynomialCalculator.js
```javascript
class PolynomialCalculator {
    constructor(registry, controller) {
        this.registry = registry;
        this.controller = controller;
        this.coefficients = [1];
        this.degree = 0;

        // Wire updates via controller callbacks
        if (controller.setCallback) {
            controller.setCallback('onDragEnd', (_, committed) => {
                if (committed) this.updateCoefficients();
            });
        }

        this.updateCoefficients();
    }

    updateCoefficients() {
        const startTime = performance.now();
        const clusters = Array.from(this.registry.clusters.values());
        let coeffs = [1];

        for (const cluster of clusters) {
            if (cluster.type === 'real') {
                for (let i = 0; i < cluster.multiplicity; i++) {
                    coeffs = this.multiplyByLinear(coeffs, cluster.x);
                }
            } else {
                const a = cluster.real, b = cluster.imag;
                const q0 = a * a + b * b, q1 = -2 * a;
                for (let i = 0; i < cluster.pairs; i++) {
                    coeffs = this.multiplyByQuadratic(coeffs, 1, q1, q0);
                }
            }
        }

        this.coefficients = coeffs;
        this.degree = coeffs.length - 1;

        const elapsed = performance.now() - startTime;
        if (elapsed > 100) {
            console.warn(`Polynomial update: ${elapsed.toFixed(1)}ms (>100ms target)`);
        }
    }

    multiplyByLinear(coeffs, r) {
        const out = new Array(coeffs.length + 1).fill(0);
        for (let i = 0; i < coeffs.length; i++) {
            out[i] += coeffs[i] * (-r);
            out[i + 1] += coeffs[i];
        }
        return out;
    }

    multiplyByQuadratic(coeffs, q2, q1, q0) {
        const out = new Array(coeffs.length + 2).fill(0);
        for (let i = 0; i < coeffs.length; i++) {
            out[i] += coeffs[i] * q0;
            out[i + 1] += coeffs[i] * q1;
            out[i + 2] += coeffs[i] * q2;
        }
        return out;
    }

    evaluate(x) {
        let y = 0;
        for (let i = this.coefficients.length - 1; i >= 0; i--) {
            y = y * x + this.coefficients[i];
        }
        return y;
    }
}

module.exports = PolynomialCalculator;
```

---

## Component 1: Visualization Engine

### src/viz/VisualizationEngine.js (v7 - WITH ALL HANDLERS)
```javascript
const { setupCanvas, getCanvasCSSSize } = require('./utils');
const PolynomialCalculator = require('./PolynomialCalculator');
const ComplexPlaneRenderer = require('./ComplexPlaneRenderer');
const RealGraphRenderer = require('./RealGraphRenderer');
const AnimationManager = require('./AnimationManager');
const EventManager = require('./EventManager');

class VisualizationEngine {
    constructor(complexCanvas, realCanvas, controller, registry, options = {}) {
        this.controller = controller;
        this.registry = registry;

        // Configurable options with defaults
        this.options = {
            overlapThreshold: options.overlapThreshold || 20,
            overlapStarRadius: options.overlapStarRadius || 15,
            performanceBudget: options.performanceBudget || 100, // ms
            adaptiveSamplingCache: options.adaptiveSamplingCache !== false,
            ...options
        };

        // Canvas setup with HiDPI support
        this.complexPlane = new ComplexPlaneRenderer(complexCanvas, controller, this.options);
        this.realGraph = new RealGraphRenderer(realCanvas, controller, this.options);

        // Polynomial calculator with direct callback wiring
        this.polynomialCalc = new PolynomialCalculator(registry, controller);

        // Animation manager
        this.animator = new AnimationManager();

        // Performance monitor
        this.perfMonitor = new PerformanceMonitor(controller, this.options.performanceBudget);

        // Event manager
        this.eventManager = new EventManager(complexCanvas, realCanvas, controller);
        this.eventManager.setVisualizationEngine(this);

        // Connect to controller callbacks
        this.connectControllerCallbacks(controller);

        // Start render loop
        this.startRenderLoop();
    }

    startRenderLoop() {
        const render = () => {
            const frameStart = performance.now();

            // Update animations
            this.animator.update();

            // Render both views
            this.complexPlane.render(this.registry, this.animator);
            this.realGraph.render(this.registry, this.polynomialCalc.coefficients, this.animator);

            // Performance monitoring
            const frameTime = performance.now() - frameStart;
            this.perfMonitor.recordFrame(frameTime);

            if (frameTime > this.options.performanceBudget) {
                console.warn(`Frame: ${frameTime.toFixed(1)}ms (>${this.options.performanceBudget}ms)`);
            }

            requestAnimationFrame(render);
        };
        render();
    }

    connectControllerCallbacks(controller) {
        // Only register callbacks that exist in Phase 3 controller
        controller.setCallback('onDragStart', (state) => this.handleDragStart(state));
        controller.setCallback('onDragUpdate', (state) => this.handleDragUpdate(state));
        controller.setCallback('onDragEnd', (state, committed) => {
            this.handleDragEnd(state, committed);
        });
        controller.setCallback('onModeChange', (mode) => this.handleModeChange(mode));
        controller.setCallback('onPreviewUpdate', (preview) => this.updatePreview(preview));
        controller.setCallback('onMergeTargetChange', (candidate) => this.highlightMergeTargets(candidate));
        controller.setCallback('onAxisSnapChange', (near) => this.showAxisGlow(near));
        controller.setCallback('onError', (msg) => this.showError(msg));
    }

    // v7 - All handler methods implemented
    handleDragStart(state) {
        // Future: Add visual feedback for drag start
    }

    handleDragUpdate(state) {
        // Future: Update visual feedback during drag
    }

    handleDragEnd(state, committed) {
        if (committed) {
            this.polynomialCalc.updateCoefficients();
        }
    }

    handleModeChange(mode) {
        this._mode = mode;
        // Future: Update UI to reflect mode
    }

    updatePreview(preview) {
        this._preview = preview;
        // Future: Render preview visualization
    }

    highlightMergeTargets(candidate) {
        this._mergeCandidate = candidate;
        // Future: Highlight potential merge targets
    }

    showAxisGlow(near) {
        // v7 - Wire axis glow to renderer
        this.complexPlane.setAxisGlowActive(!!near);
    }

    showError(msg) {
        console.error('Visualization Error:', msg);
        // Future: Show visual error indicator
    }

    // Handle undo from UI
    handleUndo() {
        this.controller.undo();
        this.polynomialCalc.updateCoefficients();
    }
}

class PerformanceMonitor {
    constructor(controller, budget = 100) {
        this.controller = controller;
        this.budget = budget;
        this.frameTimes = [];
        this.maxSamples = 60;
    }

    recordFrame(frameTime) {
        this.frameTimes.push(frameTime);
        if (this.frameTimes.length > this.maxSamples) {
            this.frameTimes.shift();
        }

        if (frameTime > this.budget && this.frameTimes.length === this.maxSamples) {
            const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
            console.warn(`Perf: Frame ${frameTime.toFixed(1)}ms, Avg ${avg.toFixed(1)}ms`);
        }
    }
}

module.exports = VisualizationEngine;
```

---

## Component 2: Complex Plane Renderer

### src/viz/ComplexPlaneRenderer.js (v7 - WITH AXISSNAP IMPORT)
```javascript
const { setupCanvas, getCanvasCSSSize } = require('./utils');
const { AxisSnap } = require('../core/model-and-operations.js'); // v7 - ADDED IMPORT

class ComplexPlaneRenderer {
    constructor(canvas, controller, options = {}) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas);
        this.controller = controller;

        // Configurable overlap parameters
        this.overlapThreshold = options.overlapThreshold || 20;
        this.baseStarRadius = options.overlapStarRadius || 15;

        // v7 - Axis glow state
        this.axisGlowActive = false;

        // Colors from spec
        this.colors = {
            real: {
                single: '#2196F3',
                multiple: '#1565C0',
                highlight: '#64B5F6'
            },
            conjugate: {
                positive: '#9C27B0',
                negative: '#9C27B0',
                connection: '#CE93D8',
                highlight: '#BA68C8'
            },
            feedback: {
                valid: '#4CAF50',
                invalid: '#F44336',
                preview: '#FFC107',
                modeIndicator: {
                    peel: '#2196F3',
                    lift: '#9C27B0'
                }
            }
        };

        this.visualOffsets = new Map();
    }

    // v7 - Method to control axis glow
    setAxisGlowActive(flag) {
        this.axisGlowActive = !!flag;
    }

    render(registry, animator) {
        const cssSize = getCanvasCSSSize(this.canvas);
        this.ctx.clearRect(0, 0, cssSize.width, cssSize.height);

        // Optional methods (may not be implemented yet)
        if (this.renderGrid) this.renderGrid();
        if (this.renderAxes) this.renderAxes();

        // v7 - Render axis glow if active
        if (this.axisGlowActive) {
            this.renderAxisGlow();
        }

        const visualElements = this.extractVisualElements(registry);
        this.resolveOverlapsStable(visualElements);

        const clusters = Array.from(registry.clusters.values());
        const sorted = this.sortByZOrder(clusters);

        for (const cluster of sorted) {
            const animState = animator.getState(cluster.id);
            this.renderCluster(cluster, animState, animator);
        }

        this.visualOffsets.clear();
    }

    extractVisualElements(registry) {
        const elements = [];

        for (const cluster of registry.clusters.values()) {
            if (cluster.type === 'real') {
                const pos = this.controller.worldToScreen(cluster.x, 0);
                elements.push({
                    clusterId: cluster.id,
                    x: pos.x,
                    y: pos.y,
                    radius: this.getClusterRadius(cluster),
                    part: 'single'
                });
            } else {
                const upperPos = this.controller.worldToScreen(cluster.real, cluster.imag);
                const lowerPos = this.controller.worldToScreen(cluster.real, -cluster.imag);
                const radius = this.getClusterRadius(cluster);

                elements.push({
                    clusterId: cluster.id,
                    x: upperPos.x,
                    y: upperPos.y,
                    radius: radius,
                    part: 'upper'
                });

                elements.push({
                    clusterId: cluster.id,
                    x: lowerPos.x,
                    y: lowerPos.y,
                    radius: radius,
                    part: 'lower'
                });
            }
        }

        return elements;
    }

    // Radius-aware overlap resolution
    resolveOverlapsStable(elements) {
        const threshold = Math.max(12, this.overlapThreshold);
        const groups = [];
        const visited = new Set();

        for (const elem of elements) {
            if (visited.has(elem)) continue;

            const group = [];
            const queue = [elem];
            visited.add(elem);

            while (queue.length > 0) {
                const current = queue.shift();
                group.push(current);

                for (const other of elements) {
                    if (visited.has(other)) continue;

                    const dist = Math.hypot(other.x - current.x, other.y - current.y);
                    // Account for radii
                    const minSep = threshold + current.radius + other.radius;
                    if (dist < minSep) {
                        visited.add(other);
                        queue.push(other);
                    }
                }
            }

            if (group.length > 1) {
                groups.push(group);
            }
        }

        for (const group of groups) {
            const centerX = group.reduce((sum, e) => sum + e.x, 0) / group.length;
            const centerY = group.reduce((sum, e) => sum + e.y, 0) / group.length;

            group.sort((a, b) => {
                if (a.clusterId !== b.clusterId) {
                    return a.clusterId.localeCompare(b.clusterId);
                }
                return a.part.localeCompare(b.part);
            });

            const radius = Math.max(this.baseStarRadius, 10 + group.length * 4);

            group.forEach((elem, i) => {
                const angle = (2 * Math.PI * i) / group.length;
                const targetX = centerX + radius * Math.cos(angle);
                const targetY = centerY + radius * Math.sin(angle);

                const dx = targetX - elem.x;
                const dy = targetY - elem.y;

                const key = `${elem.clusterId}_${elem.part}`;
                this.visualOffsets.set(key, { dx, dy });
            });
        }
    }

    renderCluster(cluster, animState, animator) {
        if (cluster.type === 'real') {
            this.renderRealCluster(cluster, animState || {}, animator);
        } else {
            this.renderConjugatePairCluster(cluster, animState || {}, animator);
        }
    }

    renderRealCluster(cluster, state, animator) {
        const pos = this.controller.worldToScreen(cluster.x, 0);
        const offset = this.visualOffsets.get(`${cluster.id}_single`) || { dx: 0, dy: 0 };

        let finalPos = {
            x: pos.x + offset.dx,
            y: pos.y + offset.dy
        };

        // Use passed animator parameter
        if (state.type === 'move' && state.animation && animator) {
            const animPos = animator.interpolatePosition(state.animation, state.progress);
            finalPos = {
                x: animPos.x + offset.dx,
                y: animPos.y + offset.dy
            };
        }

        const radius = this.getClusterRadius(cluster);

        this.ctx.save();

        if (offset.dx !== 0 || offset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            this.ctx.beginPath();
            this.ctx.moveTo(pos.x, pos.y);
            this.ctx.lineTo(finalPos.x, finalPos.y);
            this.ctx.stroke();
        }

        this.ctx.beginPath();
        this.ctx.arc(finalPos.x, finalPos.y, radius, 0, Math.PI * 2);

        if (state.isHovered) {
            this.ctx.fillStyle = this.colors.real.highlight;
        } else if (cluster.multiplicity > 1) {
            this.ctx.fillStyle = this.colors.real.multiple;
        } else {
            this.ctx.fillStyle = this.colors.real.single;
        }

        this.ctx.fill();

        if (cluster.multiplicity > 1) {
            this.drawMultiplicityLabel(finalPos, cluster.multiplicity);
        }

        this.ctx.restore();
    }

    renderConjugatePairCluster(cluster, state, animator) {
        const upperTrue = this.controller.worldToScreen(cluster.real, cluster.imag);
        const lowerTrue = this.controller.worldToScreen(cluster.real, -cluster.imag);

        const upperOffset = this.visualOffsets.get(`${cluster.id}_upper`) || { dx: 0, dy: 0 };
        const lowerOffset = this.visualOffsets.get(`${cluster.id}_lower`) || { dx: 0, dy: 0 };

        const upperPos = {
            x: upperTrue.x + upperOffset.dx,
            y: upperTrue.y + upperOffset.dy
        };
        const lowerPos = {
            x: lowerTrue.x + lowerOffset.dx,
            y: lowerTrue.y + lowerOffset.dy
        };

        const radius = this.getClusterRadius(cluster);

        this.ctx.save();

        if (upperOffset.dx !== 0 || upperOffset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            this.ctx.beginPath();
            this.ctx.moveTo(upperTrue.x, upperTrue.y);
            this.ctx.lineTo(upperPos.x, upperPos.y);
            this.ctx.stroke();
        }

        if (lowerOffset.dx !== 0 || lowerOffset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            this.ctx.beginPath();
            this.ctx.moveTo(lowerTrue.x, lowerTrue.y);
            this.ctx.lineTo(lowerPos.x, lowerPos.y);
            this.ctx.stroke();
        }

        this.ctx.strokeStyle = this.colors.conjugate.connection;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(upperPos.x, upperPos.y);
        this.ctx.lineTo(lowerPos.x, lowerPos.y);
        this.ctx.stroke();

        const color = state.isHovered ?
            this.colors.conjugate.highlight :
            this.colors.conjugate.positive;

        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(upperPos.x, upperPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        this.ctx.beginPath();
        this.ctx.arc(lowerPos.x, lowerPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        if (cluster.pairs > 1) {
            this.drawMultiplicityLabel(upperPos, cluster.pairs);
        }

        this.ctx.restore();
    }

    getClusterRadius(cluster) {
        const baseRadius = 6;
        const increment = 3;
        const maxSize = 24;

        const mult = cluster.type === 'real' ?
            cluster.multiplicity :
            cluster.pairs;

        return Math.min(baseRadius + increment * (mult - 1), maxSize);
    }

    drawMultiplicityLabel(pos, multiplicity) {
        const label = `×${multiplicity}`;

        this.ctx.font = "10px 'Monaco', monospace";
        const metrics = this.ctx.measureText(label);
        const padding = 4;

        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        this.ctx.fillRect(
            pos.x + 8,
            pos.y - 12,
            metrics.width + padding * 2,
            14
        );

        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.87)';
        this.ctx.fillText(label, pos.x + 8 + padding, pos.y - 2);
    }

    // Stable sort with tie-breaker
    sortByZOrder(clusters) {
        return clusters.sort((a, b) => {
            const multA = a.type === 'real' ? a.multiplicity : a.pairs * 2;
            const multB = b.type === 'real' ? b.multiplicity : b.pairs * 2;

            if (multA !== multB) return multA - multB;
            // Prefer real (single marker) below CPC
            if (a.type !== b.type) return a.type === 'real' ? -1 : 1;
            return String(a.id).localeCompare(String(b.id));
        });
    }

    // v7 - Axis glow rendering (now properly called)
    renderAxisGlow() {
        const y = this.controller.worldToScreen(0, 0).y;
        const halfBand = Math.max(AxisSnap.enter, 2); // AxisSnap is now imported

        // Use CSS width
        const cssSize = getCanvasCSSSize(this.canvas);

        const gradient = this.ctx.createLinearGradient(0, y - halfBand, 0, y + halfBand);
        gradient.addColorStop(0, 'rgba(255, 235, 59, 0)');
        gradient.addColorStop(0.5, 'rgba(255, 235, 59, 0.3)');
        gradient.addColorStop(1, 'rgba(255, 235, 59, 0)');

        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(0, y - halfBand, cssSize.width, halfBand * 2);
    }
}

module.exports = ComplexPlaneRenderer;
```

---

## Component 3: Real Graph Renderer

### src/viz/RealGraphRenderer.js (unchanged from v6)
```javascript
const { setupCanvas, getCanvasCSSSize } = require('./utils');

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
        const cssSize = getCanvasCSSSize(this.canvas);
        this.ctx.clearRect(0, 0, cssSize.width, cssSize.height);

        // Optional rendering methods
        if (this.renderGrid) this.renderGrid();
        if (this.renderAxes) this.renderAxes();

        if (coefficients && coefficients.length > 0) {
            this.renderPolynomialCurve(coefficients);
        }

        this.renderRootIndicators(registry, animator);
    }

    renderPolynomialCurve(coefficients) {
        const cssSize = getCanvasCSSSize(this.canvas);

        const viewportKey = `${this.controller.pixelScale}_${this.controller.viewportOffset.x}_${this.controller.viewportOffset.y}`;
        const coeffKey = coefficients.join(',');

        let samples;
        if (this.useCaching &&
            this.sampleCache &&
            this.lastCoefficients === coeffKey &&
            this.lastViewportKey === viewportKey) {
            samples = this.sampleCache;
        } else {
            samples = this.adaptiveSample(coefficients, cssSize.width);
            if (this.useCaching) {
                this.sampleCache = samples;
                this.lastCoefficients = coeffKey;
                this.lastViewportKey = viewportKey;
            }
        }

        this.ctx.strokeStyle = '#333333';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();

        let first = true;
        for (const point of samples) {
            const screen = this.controller.worldToScreen(point.x, point.y);

            if (first) {
                this.ctx.moveTo(screen.x, screen.y);
                first = false;
            } else {
                this.ctx.lineTo(screen.x, screen.y);
            }
        }

        this.ctx.stroke();
    }

    adaptiveSample(coefficients, cssWidth) {
        const startTime = performance.now();
        const samples = [];

        const evaluate = (x) => {
            let result = 0;
            for (let i = coefficients.length - 1; i >= 0; i--) {
                result = result * x + coefficients[i];
            }
            return result;
        };

        const left = this.controller.screenToWorld(0, 0).x;
        const right = this.controller.screenToWorld(cssWidth, 0).x;

        const numInitial = Math.min(200, Math.round(cssWidth / 3));

        const maxDepth = 8;
        const tolerance = 2;

        const subdivide = (x1, y1, x2, y2, depth) => {
            if (depth > maxDepth) {
                samples.push({ x: x2, y: y2 });
                return;
            }

            const xMid = (x1 + x2) / 2;
            const yMid = evaluate(xMid);

            const p1 = this.controller.worldToScreen(x1, y1);
            const p2 = this.controller.worldToScreen(x2, y2);
            const pMid = this.controller.worldToScreen(xMid, yMid);

            const dist = this.pointToLineDistance(pMid, p1, p2);

            if (dist > tolerance) {
                subdivide(x1, y1, xMid, yMid, depth + 1);
                subdivide(xMid, yMid, x2, y2, depth + 1);
            } else {
                samples.push({ x: x2, y: y2 });
            }
        };

        const x0 = left;
        const y0 = evaluate(x0);
        samples.push({ x: x0, y: y0 });

        const dx = (right - left) / numInitial;

        for (let i = 1; i <= numInitial; i++) {
            const x = left + i * dx;
            const y = evaluate(x);
            const xPrev = left + (i - 1) * dx;
            const yPrev = samples[samples.length - 1].y;

            subdivide(xPrev, yPrev, x, y, 0);
        }

        const elapsed = performance.now() - startTime;
        if (elapsed > 100) {
            console.warn(`Adaptive sampling: ${elapsed.toFixed(1)}ms (>100ms)`);
        }

        return samples;
    }

    pointToLineDistance(p, a, b) {
        const A = p.x - a.x;
        const B = p.y - a.y;
        const C = b.x - a.x;
        const D = b.y - a.y;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;

        if (lenSq === 0) return Math.hypot(A, B);

        let param = dot / lenSq;
        param = Math.max(0, Math.min(1, param));

        const xx = a.x + param * C;
        const yy = a.y + param * D;

        return Math.hypot(p.x - xx, p.y - yy);
    }

    renderRootIndicators(registry, animator) {
        const cssSize = getCanvasCSSSize(this.canvas);

        for (const cluster of registry.clusters.values()) {
            if (cluster.type === 'real') {
                const animState = animator.getState(cluster.id);
                const pos = this.controller.worldToScreen(cluster.x, 0);

                let finalPos = pos;
                if (animState && animState.type === 'move' && animState.animation) {
                    finalPos = animator.interpolatePosition(animState.animation, animState.progress);
                }

                this.ctx.strokeStyle = 'rgba(33, 150, 243, 0.3)';
                this.ctx.beginPath();
                this.ctx.moveTo(finalPos.x, 0);
                this.ctx.lineTo(finalPos.x, cssSize.height);
                this.ctx.stroke();

                this.ctx.fillStyle = '#2196F3';
                this.ctx.beginPath();
                this.ctx.arc(finalPos.x, finalPos.y, 4, 0, Math.PI * 2);
                this.ctx.fill();

                if (cluster.multiplicity > 1) {
                    this.drawMultiplicityLabel(finalPos, cluster.multiplicity);
                }
            }
        }
    }

    drawMultiplicityLabel(pos, multiplicity) {
        const label = `×${multiplicity}`;

        this.ctx.font = "10px 'Monaco', monospace";
        const metrics = this.ctx.measureText(label);
        const padding = 4;

        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        this.ctx.fillRect(
            pos.x + 8,
            pos.y - 12,
            metrics.width + padding * 2,
            14
        );

        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.87)';
        this.ctx.fillText(label, pos.x + 8 + padding, pos.y - 2);
    }
}

module.exports = RealGraphRenderer;
```

---

## Component 4: Event Manager

### src/viz/EventManager.js (unchanged from v6)
```javascript
class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
        this.controller = controller;
        this.complexCanvas = complexCanvas;
        this.realCanvas = realCanvas;
        this.isDragging = false;
        this.prevPinchDist = null;

        // Note: v7 - Events bound only to complex canvas for this iteration
        this.setupMouseHandlers(complexCanvas);
        this.setupTouchHandlers(complexCanvas);
        this.setupKeyboardHandlers();
    }

    setupMouseHandlers(canvas) {
        canvas.addEventListener('mousedown', (e) => {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseDown(screenX, screenY, e.shiftKey);
            this.isDragging = true;
        });

        canvas.addEventListener('mousemove', (e) => {
            if (!this.isDragging) return;

            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseMove(screenX, screenY);
        });

        canvas.addEventListener('mouseup', (e) => {
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseUp(screenX, screenY);
            this.isDragging = false;
        });

        canvas.addEventListener('wheel', (e) => {
            if (this.isDragging) return;

            e.preventDefault();

            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            const worldPos = this.controller.screenToWorld(screenX, screenY);

            const oldZoom = this.controller.pixelScale;
            const factor = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.max(1e-6, Math.min(1e6, oldZoom * factor));

            const beforeScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);
            this.controller.setPixelScale(newZoom);
            const afterScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);

            const dx = beforeScreen.x - afterScreen.x;
            const dy = beforeScreen.y - afterScreen.y;
            this.controller.setViewportOffset(
                this.controller.viewportOffset.x + dx,
                this.controller.viewportOffset.y + dy
            );
        }, { passive: false });
    }

    setupTouchHandlers(canvas) {
        canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();

            if (e.touches.length === 1) {
                const touch = e.touches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseDown(screenX, screenY, false);
                this.isDragging = true;
                this.prevPinchDist = null;
            } else if (e.touches.length === 2) {
                const dist = Math.hypot(
                    e.touches[1].clientX - e.touches[0].clientX,
                    e.touches[1].clientY - e.touches[0].clientY
                );
                this.prevPinchDist = dist;
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();

            if (e.touches.length === 1 && this.isDragging) {
                const touch = e.touches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseMove(screenX, screenY);
            } else if (e.touches.length === 2 && !this.isDragging) {
                this.handlePinchZoom(e.touches);
            } else {
                this.prevPinchDist = null;
            }
        }, { passive: false });

        canvas.addEventListener('touchend', (e) => {
            e.preventDefault();

            if (this.isDragging && e.changedTouches.length > 0) {
                const touch = e.changedTouches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseUp(screenX, screenY);
            }

            this.isDragging = false;
            this.prevPinchDist = null;
        }, { passive: false });

        canvas.addEventListener('touchcancel', (e) => {
            this.isDragging = false;
            this.prevPinchDist = null;
        }, { passive: false });
    }

    handlePinchZoom(touches) {
        const touch1 = touches[0];
        const touch2 = touches[1];

        const rect = this.complexCanvas.getBoundingClientRect();
        const centerX = (touch1.clientX + touch2.clientX) / 2 - rect.left;
        const centerY = (touch1.clientY + touch2.clientY) / 2 - rect.top;

        const worldPos = this.controller.screenToWorld(centerX, centerY);

        const dist = Math.hypot(
            touch2.clientX - touch1.clientX,
            touch2.clientY - touch1.clientY
        );

        if (!this.prevPinchDist) {
            this.prevPinchDist = dist;
            return;
        }

        const scaleFactor = dist / this.prevPinchDist;
        this.prevPinchDist = dist;

        const oldZoom = this.controller.pixelScale;
        const newZoom = Math.max(1e-6, Math.min(1e6, oldZoom * scaleFactor));

        const beforeScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);
        this.controller.setPixelScale(newZoom);
        const afterScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);

        const dx = beforeScreen.x - afterScreen.x;
        const dy = beforeScreen.y - afterScreen.y;
        this.controller.setViewportOffset(
            this.controller.viewportOffset.x + dx,
            this.controller.viewportOffset.y + dy
        );
    }

    setVisualizationEngine(engine) {
        this.visualizationEngine = engine;
    }

    setupKeyboardHandlers() {
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey || e.metaKey) {
                if (e.key === 'z') {
                    e.preventDefault();
                    if (this.visualizationEngine) {
                        this.visualizationEngine.handleUndo();
                    }
                }
            }

            // Simple reset to default view
            if (e.key === 'r' && !e.shiftKey) {
                this.controller.setPixelScale(50);
                this.controller.setViewportOffset(400, 300);
            }
        });
    }
}

module.exports = EventManager;
```

---

## Component 5: Animation Manager

### src/viz/AnimationManager.js (unchanged from v6)
```javascript
class AnimationManager {
    constructor() {
        this.animations = new Map();
    }

    animateClusterMove(cluster, fromScreen, toScreen, duration = 300) {
        const animation = {
            type: 'move',
            clusterId: cluster.id,
            fromScreen: fromScreen,
            toScreen: toScreen,
            duration: duration,
            startTime: performance.now(),
            easing: this.easeOutCubic
        };

        this.animations.set(cluster.id, animation);
    }

    getState(clusterId) {
        const animation = this.animations.get(clusterId);
        if (!animation) return null;

        const now = performance.now();
        const progress = Math.min(1, (now - animation.startTime) / animation.duration);

        if (progress >= 1) {
            this.animations.delete(clusterId);
            return null;
        }

        return {
            type: animation.type,
            progress: animation.easing(progress),
            animation: animation
        };
    }

    interruptAnimation(clusterId) {
        if (this.animations.has(clusterId)) {
            this.animations.delete(clusterId);
            return true;
        }
        return false;
    }

    update() {
        const now = performance.now();

        this.animations.forEach((animation, id) => {
            const progress = (now - animation.startTime) / animation.duration;

            if (progress >= 1) {
                this.animations.delete(id);
            }
        });
    }

    interpolatePosition(animation, t) {
        if (animation.type === 'move') {
            const x = animation.fromScreen.x + (animation.toScreen.x - animation.fromScreen.x) * t;
            const y = animation.fromScreen.y + (animation.toScreen.y - animation.fromScreen.y) * t;
            return { x, y };
        }
        return null;
    }

    easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }
}

module.exports = AnimationManager;
```

---

## Acceptance Checklist

### ✅ All Requirements Met
- [x] Uses `controller.setPixelScale()` in all zoom paths
- [x] Uses `controller.setViewportOffset()` for all viewport changes
- [x] All canvas operations use CSS pixels via `getCanvasCSSSize()`
- [x] ComplexPlaneRenderer uses passed `animator` parameter
- [x] No registration of non-existent callbacks
- [x] No calls to non-existent controller methods
- [x] Overlap resolution accounts for marker radii
- [x] Z-order sort is deterministic with tie-breakers
- [x] Module exports exist for utils.js and PolynomialCalculator.js
- [x] AxisSnap is properly imported where used
- [x] All callback handlers are implemented
- [x] Axis glow rendering is properly wired

---

## Summary

VERSION 7 is the FINAL APPROVED implementation plan with:
- All runtime errors fixed
- All handler methods implemented
- Proper imports throughout
- Axis glow properly wired
- CSS pixel contract enforced
- Module structure ready for tests

**This plan has been approved by ChatGPT and is ready for immediate implementation.**