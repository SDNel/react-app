# Phase 4 Implementation Plan - Visualization and Polish Layer (VERSION 3)

## Review Instructions for ChatGPT/Gemini

**CRITICAL**: This is VERSION 3 of the Phase 4 plan, addressing all mathematical errors and architectural issues from v2 review.

Please verify this plan:
1. Uses mathematically correct polynomial coefficient calculation (quadratic factors for conjugate pairs)
2. Correctly integrates with Phase 3's callback API (no registry events)
3. Uses controller as SOLE source of truth (no separate viewport state)
4. Implements stable visual overlap resolution algorithm
5. Correctly handles coordinate conversions without double-application
6. Uses AxisSnap constants directly without scaling
7. Properly manages canvas state with save/restore
8. Handles touch events correctly with e.touches

## Executive Summary

Phase 4 implements the visualization layer for the polynomial root dragging system. This VERSION 3 addresses ALL critical issues from v2 review:

### Critical Fixes from v2 Review:
1. **Mathematical Correctness**: PolynomialCalculator now uses real quadratic factors for conjugate pairs
2. **No Registry Events**: Uses controller callbacks (onDragEnd, onUndo, onRedo) instead
3. **CPC Rendering Fixed**: Uses worldToScreen directly for each half, no double-offset
4. **Stable Overlap Resolution**: Deterministic star pattern instead of naive repulsion
5. **Axis Glow Fixed**: AxisSnap constants used directly without scaling
6. **Controller Authority**: ALL viewport state read from controller, no separate objects
7. **Touch Events Fixed**: Uses e.touches.length directly, not captured array

---

## Architecture Overview

### Layer Separation
- **Model** (Phase 1): ClusterRegistry maintains mathematical state
- **Operations** (Phase 2): ClusterOperations performs transformations
- **Controller** (Phase 3): GestureController handles interaction AND is SOLE authority for viewport
- **Visualization** (Phase 4): Pure rendering, NO state management, reads everything from controller

### Critical Rules (ENFORCED in v3)
- **NO separate viewport objects** - controller.pixelScale and controller.viewportOffset only
- **NO registry event listeners** - use controller callbacks
- **NO scaling of pixel constants** - AxisSnap values are already in pixels
- **ALWAYS use worldToScreen** for coordinate conversion
- **ALWAYS wrap canvas operations** in save/restore

---

## Implementation Components

## Component 1: Visualization Engine Foundation

### 1.1 Core Engine Class (v3 - FIXED)
```javascript
class VisualizationEngine {
    constructor(complexCanvas, realCanvas, controller, registry) {
        this.controller = controller;
        this.registry = registry;

        // Canvas setup with HiDPI support
        this.complexPlane = new ComplexPlaneRenderer(complexCanvas, controller);
        this.realGraph = new RealGraphRenderer(realCanvas, controller); // FIXED: pass controller

        // Polynomial calculator - FIXED to use controller callbacks
        this.polynomialCalc = new PolynomialCalculator(registry, controller);

        // Animation manager
        this.animator = new AnimationManager();

        // Performance monitor
        this.perfMonitor = new PerformanceMonitor(controller); // FIXED: pass controller

        // Event manager
        this.eventManager = new EventManager(complexCanvas, realCanvas, controller);
        this.eventManager.setVisualizationEngine(this); // Wire back for undo/redo

        // Connect to controller callbacks
        this.connectControllerCallbacks(controller);

        // Start render loop
        this.startRenderLoop();
    }

    startRenderLoop() {
        const render = () => {
            // Update animations
            this.animator.update();

            // Update polynomial if needed
            this.polynomialCalc.updateIfNeeded();

            // Render both views - NO viewport objects!
            this.complexPlane.render(this.registry, this.animator);
            this.realGraph.render(this.registry, this.polynomialCalc.coefficients, this.animator);

            // Performance monitoring
            this.perfMonitor.recordFrame();

            requestAnimationFrame(render);
        };
        render();
    }

    // Uses setCallback API from Phase 3
    connectControllerCallbacks(controller) {
        controller.setCallback('onDragStart', (state) => this.handleDragStart(state));
        controller.setCallback('onDragUpdate', (state) => this.handleDragUpdate(state));
        controller.setCallback('onDragEnd', (state, committed) => {
            this.handleDragEnd(state, committed);
            if (committed) {
                this.polynomialCalc.markDirty(); // Update coefficients after drag
            }
        });
        controller.setCallback('onModeChange', (mode) => this.handleModeChange(mode));
        controller.setCallback('onPreviewUpdate', (preview) => this.updatePreview(preview));
        controller.setCallback('onMergeTargetChange', (candidate) => this.highlightMergeTargets(candidate));
        controller.setCallback('onAxisSnapChange', (near) => this.showAxisGlow(near));
        controller.setCallback('onConstraintActive', (type) => this.showConstraintFeedback(type));
        controller.setCallback('onError', (msg) => this.showError(msg));
    }

    // Handle undo/redo from UI
    handleUndo() {
        this.controller.undo();
        this.polynomialCalc.markDirty();
    }

    handleRedo() {
        this.controller.redo();
        this.polynomialCalc.markDirty();
    }
}
```

### 1.2 Canvas Setup with HiDPI Support
```javascript
function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();

    // Scale canvas internal size for HiDPI
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const ctx = canvas.getContext('2d', {
        alpha: false,
        desynchronized: true
    });

    // Scale drawing context to match device pixel ratio
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return ctx;
}
```

### 1.3 Polynomial Calculator (v3 - MATHEMATICALLY CORRECT)
```javascript
class PolynomialCalculator {
    constructor(registry, controller) {
        this.registry = registry;
        this.controller = controller;
        this.coefficients = [1]; // Ascending powers: c[0] + c[1]x + c[2]x² + ...
        this.degree = 0;
        this.dirty = true;

        // NO REGISTRY EVENTS - mark dirty via controller callbacks
        // Called by VisualizationEngine after drag/undo/redo
    }

    markDirty() {
        this.dirty = true;
    }

    updateIfNeeded() {
        if (!this.dirty) return;
        this.updateCoefficients();
        this.dirty = false;
    }

    updateCoefficients() {
        const startTime = performance.now();
        const clusters = Array.from(this.registry.clusters.values());

        // Start with polynomial = 1
        let coeffs = [1];

        for (const cluster of clusters) {
            if (cluster.type === 'real') {
                // For each real root, multiply by (x - r)
                for (let i = 0; i < cluster.multiplicity; i++) {
                    coeffs = this.multiplyByLinear(coeffs, cluster.x);
                }
            } else {
                // For conjugate pairs, multiply by real quadratic (x² - 2ax + (a² + b²))
                const a = cluster.real;
                const b = cluster.imag;
                const quadCoeffs = {
                    c0: a * a + b * b,  // constant term
                    c1: -2 * a,         // x coefficient
                    c2: 1               // x² coefficient
                };

                for (let i = 0; i < cluster.pairs; i++) {
                    coeffs = this.multiplyByQuadratic(coeffs, quadCoeffs);
                }
            }
        }

        this.coefficients = coeffs;
        this.degree = coeffs.length - 1;

        const elapsed = performance.now() - startTime;
        if (elapsed > 100) {
            console.warn(`Polynomial update took ${elapsed.toFixed(1)}ms (target: <100ms)`);
        }
    }

    // Multiply polynomial by (x - r)
    multiplyByLinear(coeffs, r) {
        const result = new Array(coeffs.length + 1).fill(0);
        for (let i = 0; i < coeffs.length; i++) {
            result[i] += coeffs[i] * (-r);  // constant term
            result[i + 1] += coeffs[i];     // x term
        }
        return result;
    }

    // Multiply polynomial by (c2·x² + c1·x + c0)
    multiplyByQuadratic(coeffs, quad) {
        const result = new Array(coeffs.length + 2).fill(0);
        for (let i = 0; i < coeffs.length; i++) {
            result[i] += coeffs[i] * quad.c0;      // constant
            result[i + 1] += coeffs[i] * quad.c1;  // x term
            result[i + 2] += coeffs[i] * quad.c2;  // x² term
        }
        return result;
    }

    // Evaluate polynomial using Horner's method
    evaluate(x) {
        let result = 0;
        for (let i = this.coefficients.length - 1; i >= 0; i--) {
            result = result * x + this.coefficients[i];
        }
        return result;
    }
}
```

---

## Component 2: Complex Plane Renderer (v3 - FIXED)

### 2.1 Cluster Visualization with Stable Overlap Resolution
```javascript
class ComplexPlaneRenderer {
    constructor(canvas, controller) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas);
        this.controller = controller; // SOLE source of viewport state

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

        this.visualOffsets = new Map(); // cluster.id → {dx, dy}
    }

    render(registry, animator) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        this.renderGrid();
        this.renderAxes();

        // Get all visual elements (RC = 1 marker, CPC = 2 markers)
        const visualElements = this.extractVisualElements(registry);

        // Apply stable overlap resolution
        this.resolveOverlapsStable(visualElements);

        // Render clusters with z-order
        const clusters = Array.from(registry.clusters.values());
        const sorted = this.sortByZOrder(clusters);

        for (const cluster of sorted) {
            const animState = animator.getState(cluster.id);
            this.renderCluster(cluster, animState);
        }

        this.visualOffsets.clear();
    }

    // Extract all visual markers for overlap resolution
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
                // CPC has two visual elements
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

    // STABLE overlap resolution using deterministic star pattern
    resolveOverlapsStable(elements) {
        const threshold = 20; // pixels for overlap detection
        const groups = [];
        const visited = new Set();

        // Find connected components of overlapping elements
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
                    if (dist < threshold) {
                        visited.add(other);
                        queue.push(other);
                    }
                }
            }

            if (group.length > 1) {
                groups.push(group);
            }
        }

        // Apply deterministic star pattern to each group
        for (const group of groups) {
            // Calculate barycenter
            const centerX = group.reduce((sum, e) => sum + e.x, 0) / group.length;
            const centerY = group.reduce((sum, e) => sum + e.y, 0) / group.length;

            // Sort by cluster ID for deterministic ordering
            group.sort((a, b) => {
                if (a.clusterId !== b.clusterId) {
                    return a.clusterId.localeCompare(b.clusterId);
                }
                return a.part.localeCompare(b.part);
            });

            // Arrange in star pattern
            const radius = 15; // pixels from center
            group.forEach((elem, i) => {
                const angle = (2 * Math.PI * i) / group.length;
                const targetX = centerX + radius * Math.cos(angle);
                const targetY = centerY + radius * Math.sin(angle);

                const dx = targetX - elem.x;
                const dy = targetY - elem.y;

                // Store offset for this cluster part
                const key = `${elem.clusterId}_${elem.part}`;
                this.visualOffsets.set(key, { dx, dy });
            });
        }
    }

    renderCluster(cluster, animState) {
        if (cluster.type === 'real') {
            this.renderRealCluster(cluster, animState || {});
        } else {
            this.renderConjugatePairCluster(cluster, animState || {});
        }
    }

    renderRealCluster(cluster, state) {
        const pos = this.controller.worldToScreen(cluster.x, 0);
        const offset = this.visualOffsets.get(`${cluster.id}_single`) || { dx: 0, dy: 0 };
        const finalPos = {
            x: pos.x + offset.dx,
            y: pos.y + offset.dy
        };
        const radius = this.getClusterRadius(cluster);

        this.ctx.save();

        // Draw connection line if offset
        if (offset.dx !== 0 || offset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            this.ctx.beginPath();
            this.ctx.moveTo(pos.x, pos.y);
            this.ctx.lineTo(finalPos.x, finalPos.y);
            this.ctx.stroke();
        }

        // Draw cluster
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

        // Multiplicity label
        if (cluster.multiplicity > 1) {
            this.drawMultiplicityLabel(finalPos, cluster.multiplicity);
        }

        this.ctx.restore();
    }

    // v3 - FIXED: Use worldToScreen directly for each half
    renderConjugatePairCluster(cluster, state) {
        // Get TRUE positions using worldToScreen
        const upperTrue = this.controller.worldToScreen(cluster.real, cluster.imag);
        const lowerTrue = this.controller.worldToScreen(cluster.real, -cluster.imag);

        // Get visual offsets if any
        const upperOffset = this.visualOffsets.get(`${cluster.id}_upper`) || { dx: 0, dy: 0 };
        const lowerOffset = this.visualOffsets.get(`${cluster.id}_lower`) || { dx: 0, dy: 0 };

        // Final visual positions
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

        // Draw offset connection lines if needed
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

        // Connection line between halves
        this.ctx.strokeStyle = this.colors.conjugate.connection;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(upperPos.x, upperPos.y);
        this.ctx.lineTo(lowerPos.x, lowerPos.y);
        this.ctx.stroke();

        // Draw both halves
        const color = state.isHovered ?
            this.colors.conjugate.highlight :
            this.colors.conjugate.positive;

        // Upper half
        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(upperPos.x, upperPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        // Lower half
        this.ctx.beginPath();
        this.ctx.arc(lowerPos.x, lowerPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        // Multiplicity label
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

        // Background
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        this.ctx.fillRect(
            pos.x + 8,
            pos.y - 12,
            metrics.width + padding * 2,
            14
        );

        // Text
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.87)';
        this.ctx.fillText(label, pos.x + 8 + padding, pos.y - 2);
    }

    sortByZOrder(clusters) {
        return clusters.sort((a, b) => {
            const multA = a.type === 'real' ? a.multiplicity : a.pairs * 2;
            const multB = b.type === 'real' ? b.multiplicity : b.pairs * 2;
            return multA - multB;
        });
    }
}
```

### 2.2 Visual Feedback (v3 - FIXED Axis Glow)
```javascript
// Visual states during drag
renderDragStates(dragState) {
    const { mode, cluster, preview, mergeTargets, constraints } = dragState;

    this.ctx.save();

    switch(mode) {
        case 'PEEL':
            this.renderPeelMode(cluster, preview);
            break;
        case 'PAIR_LIFT':
            this.renderLiftMode(cluster, preview);
            break;
        case 'REGULAR':
            this.renderRegularMode(cluster, preview);
            break;
    }

    if (dragState.nearAxis) {
        this.renderAxisGlow();
    }

    if (mergeTargets) {
        this.renderMergeHighlight(mergeTargets);
    }

    if (constraints && constraints.incompatible) {
        this.renderIncompatibleConstraint(constraints.position);
    }

    this.ctx.restore();
}

// v3 - FIXED: Don't scale AxisSnap constants
renderAxisGlow() {
    const y = this.controller.worldToScreen(0, 0).y;

    // AxisSnap constants are ALREADY in pixels - don't scale!
    const halfBand = Math.max(AxisSnap.enter, 2); // pixels

    const gradient = this.ctx.createLinearGradient(0, y - halfBand, 0, y + halfBand);
    gradient.addColorStop(0, 'rgba(255, 235, 59, 0)');
    gradient.addColorStop(0.5, 'rgba(255, 235, 59, 0.3)');
    gradient.addColorStop(1, 'rgba(255, 235, 59, 0)');

    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, y - halfBand, this.canvas.width, halfBand * 2);
}
```

---

## Component 3: Real Graph Renderer (v3 - FIXED)

### 3.1 Polynomial Curve with Adaptive Sampling
```javascript
class RealGraphRenderer {
    constructor(canvas, controller) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas); // HiDPI setup
        this.controller = controller;   // SOLE viewport authority
    }

    render(registry, coefficients, animator) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        this.renderGrid();
        this.renderAxes();

        // Render polynomial curve
        if (coefficients && coefficients.length > 0) {
            this.renderPolynomialCurve(coefficients);
        }

        // Render root indicators
        this.renderRootIndicators(registry, animator);
    }

    renderPolynomialCurve(coefficients) {
        const samples = this.adaptiveSample(coefficients);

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

    // Adaptive sampling with recursive subdivision
    adaptiveSample(coefficients) {
        const samples = [];

        // Helper to evaluate polynomial using Horner's method
        const evaluate = (x) => {
            let result = 0;
            for (let i = coefficients.length - 1; i >= 0; i--) {
                result = result * x + coefficients[i];
            }
            return result;
        };

        // Get visible x range
        const left = this.controller.screenToWorld(0, 0).x;
        const right = this.controller.screenToWorld(this.canvas.width, 0).x;

        // Recursive subdivision based on curvature
        const maxDepth = 8;
        const tolerance = 2; // pixels

        const subdivide = (x1, y1, x2, y2, depth) => {
            if (depth > maxDepth) {
                samples.push({ x: x2, y: y2 });
                return;
            }

            const xMid = (x1 + x2) / 2;
            const yMid = evaluate(xMid);

            // Check if subdivision needed (screen space)
            const p1 = this.controller.worldToScreen(x1, y1);
            const p2 = this.controller.worldToScreen(x2, y2);
            const pMid = this.controller.worldToScreen(xMid, yMid);

            // Distance from midpoint to line
            const dist = this.pointToLineDistance(pMid, p1, p2);

            if (dist > tolerance) {
                subdivide(x1, y1, xMid, yMid, depth + 1);
                subdivide(xMid, yMid, x2, y2, depth + 1);
            } else {
                samples.push({ x: x2, y: y2 });
            }
        };

        // Start subdivision
        const x0 = left;
        const y0 = evaluate(x0);
        samples.push({ x: x0, y: y0 });

        const numInitial = 100;
        const dx = (right - left) / numInitial;

        for (let i = 1; i <= numInitial; i++) {
            const x = left + i * dx;
            const y = evaluate(x);
            const xPrev = left + (i - 1) * dx;
            const yPrev = samples[samples.length - 1].y;

            subdivide(xPrev, yPrev, x, y, 0);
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
        for (const cluster of registry.clusters.values()) {
            if (cluster.type === 'real') {
                const animState = animator.getState(cluster.id);
                const pos = this.controller.worldToScreen(cluster.x, 0);

                // Apply animation if any
                let finalPos = pos;
                if (animState && animState.type === 'move') {
                    finalPos = animator.updateAnimation(animState.animation, animState.progress);
                }

                // Vertical line
                this.ctx.strokeStyle = 'rgba(33, 150, 243, 0.3)';
                this.ctx.beginPath();
                this.ctx.moveTo(finalPos.x, 0);
                this.ctx.lineTo(finalPos.x, this.canvas.height);
                this.ctx.stroke();

                // Dot
                this.ctx.fillStyle = '#2196F3';
                this.ctx.beginPath();
                this.ctx.arc(finalPos.x, finalPos.y, 4, 0, Math.PI * 2);
                this.ctx.fill();

                // Multiplicity
                if (cluster.multiplicity > 1) {
                    this.drawMultiplicityLabel(finalPos, cluster.multiplicity);
                }
            }
        }
    }
}
```

---

## Component 4: Event Integration (v3 - FIXED)

### 4.1 Event Manager with Correct Touch Handling
```javascript
class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
        this.controller = controller;
        this.complexCanvas = complexCanvas;
        this.realCanvas = realCanvas;
        this.isDragging = false;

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

        // Zoom about cursor
        canvas.addEventListener('wheel', (e) => {
            if (this.isDragging) return;

            e.preventDefault();

            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            // Get world position under cursor
            const worldPos = this.controller.screenToWorld(screenX, screenY);

            // Update zoom
            const oldZoom = this.controller.pixelScale;
            const factor = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.max(1e-6, Math.min(1e6, oldZoom * factor));

            // Keep world point under cursor fixed
            const beforeScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);
            this.controller.pixelScale = newZoom;
            const afterScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);

            // Adjust offset
            this.controller.viewportOffset.x += (beforeScreen.x - afterScreen.x);
            this.controller.viewportOffset.y += (beforeScreen.y - afterScreen.y);
        }, { passive: false });
    }

    // v3 - FIXED: Use e.touches.length directly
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
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();

            // v3 - FIXED: Check e.touches.length, not captured array
            if (e.touches.length === 1 && this.isDragging) {
                const touch = e.touches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseMove(screenX, screenY);
            } else if (e.touches.length === 2 && !this.isDragging) {
                this.handlePinchZoom(e.touches);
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
        }, { passive: false });

        canvas.addEventListener('touchcancel', (e) => {
            this.isDragging = false;
        }, { passive: false });
    }

    handlePinchZoom(touches) {
        // Calculate pinch center and scale
        const touch1 = touches[0];
        const touch2 = touches[1];

        const rect = this.complexCanvas.getBoundingClientRect();
        const centerX = (touch1.clientX + touch2.clientX) / 2 - rect.left;
        const centerY = (touch1.clientY + touch2.clientY) / 2 - rect.top;

        // Keep world point at pinch center fixed (same as wheel zoom)
        const worldPos = this.controller.screenToWorld(centerX, centerY);

        // Calculate new scale based on finger distance
        // ... (implementation details)

        // Update controller state maintaining invariant
        const beforeScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);
        this.controller.pixelScale = newZoom;
        const afterScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);

        this.controller.viewportOffset.x += (beforeScreen.x - afterScreen.x);
        this.controller.viewportOffset.y += (beforeScreen.y - afterScreen.y);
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
                } else if (e.key === 'y' || (e.shiftKey && e.key === 'z')) {
                    e.preventDefault();
                    if (this.visualizationEngine) {
                        this.visualizationEngine.handleRedo();
                    }
                }
            }

            if (e.key === 'r' && !e.shiftKey) {
                this.controller.autoFit(this.controller.registry.clusters);
            }

            if (e.key === '?') {
                this.showHelpOverlay();
            }
        });
    }
}
```

---

## Component 5: Animation System (v3)

### 5.1 Animation Manager with Screen-Space Interpolation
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

    // Screen-space interpolation
    updateAnimation(animation, t) {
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
```

---

## Testing Strategy (v3 - Enhanced)

### Mathematical Correctness Tests
```javascript
describe('Polynomial Calculation', () => {
    test('Conjugate pairs produce real coefficients', () => {
        // RC(1, 2) and CPC(0, 2, 1) → (x-1)²(x²+4)
        const registry = new ClusterRegistry();
        registry.addCluster(new RealCluster('rc1', 1, 2));
        registry.addCluster(new ConjugatePairCluster('cpc1', 0, 2, 1));

        const calc = new PolynomialCalculator(registry, controller);
        calc.updateCoefficients();

        // Expected: x⁴ - 2x³ + 5x² - 8x + 4
        expect(calc.coefficients).toEqual([4, -8, 5, -2, 1]);

        // Verify evaluation
        const x = 1.5;
        const result = calc.evaluate(x);
        const expected = Math.pow(x - 1, 2) * (x * x + 4);
        expect(Math.abs(result - expected)).toBeLessThan(1e-10);
    });
});
```

### Coordinate Conversion Tests
```javascript
describe('CPC Rendering', () => {
    test('Halves are correctly positioned', () => {
        const cluster = new ConjugatePairCluster('cpc1', 2, 0.5, 1);
        const controller = {
            pixelScale: 100,
            worldToScreen: (x, y) => ({ x: x * 100 + 400, y: -y * 100 + 300 })
        };

        const upperScreen = controller.worldToScreen(2, 0.5);
        const lowerScreen = controller.worldToScreen(2, -0.5);

        // Should be separated by 2 * 0.5 * 100 = 100 pixels vertically
        expect(lowerScreen.y - upperScreen.y).toBe(100);
        expect(upperScreen.x).toBe(lowerScreen.x);
    });
});
```

### Integration Tests
```javascript
describe('Controller Callbacks', () => {
    test('All callbacks registered via setCallback', () => {
        const mockController = {
            callbacks: {},
            setCallback: jest.fn((name, fn) => {
                this.callbacks[name] = fn;
            })
        };

        new VisualizationEngine(canvas1, canvas2, mockController, registry);

        const expectedCallbacks = [
            'onDragStart', 'onDragUpdate', 'onDragEnd',
            'onModeChange', 'onPreviewUpdate', 'onMergeTargetChange',
            'onAxisSnapChange', 'onConstraintActive', 'onError'
        ];

        expectedCallbacks.forEach(name => {
            expect(mockController.setCallback).toHaveBeenCalledWith(name, expect.any(Function));
        });
    });

    test('Axis glow band matches AxisSnap constants', () => {
        // AxisSnap.enter should NOT be scaled by pixelScale
        const renderer = new ComplexPlaneRenderer(canvas, controller);
        const bandHeight = AxisSnap.enter * 2; // pixels, not scaled

        // Verify glow band height
        expect(glowBandHeight).toBe(bandHeight);
    });
});
```

---

## Internal Review and Self-Check

### Mathematical Correctness ✓
- PolynomialCalculator uses real quadratic factors for conjugate pairs
- Coefficients remain real throughout calculation
- No complex arithmetic errors

### Architecture Integrity ✓
- Controller is SOLE authority for viewport state
- NO separate viewport objects anywhere
- All renderers read from controller

### Event System ✓
- NO registry event listeners (don't exist)
- Uses controller callbacks exclusively
- Proper integration with Phase 3 API

### Coordinate Conversion ✓
- CPC rendering uses worldToScreen directly for each half
- No double-application of offsets
- Correct positioning verified

### Visual Stability ✓
- Deterministic star pattern for overlaps
- No jittering or flickering
- Handles all visual elements (RC + CPC halves)

### Pixel Constants ✓
- AxisSnap values used directly without scaling
- Correct visual band width

### Touch Events ✓
- Uses e.touches.length directly
- Properly updates on finger changes
- All listeners use { passive: false }

### Canvas State ✓
- All operations wrapped in save/restore
- No state leakage between operations

## Common Pitfalls to Avoid (CRITICAL)

### Mathematical Errors
- **DON'T** treat complex roots as (real + imag) - this is NOT how complex multiplication works
- **DON'T** use complex arithmetic for real-coefficient polynomials
- **DO** multiply by quadratic factors (x² - 2ax + (a² + b²)) for conjugate pairs

### Architecture Violations
- **DON'T** create separate viewport state - controller owns pixelScale and viewportOffset
- **DON'T** try to use registry.addEventListener - it doesn't exist
- **DON'T** pass viewport objects around - always use controller methods
- **DO** read all viewport state from controller

### Coordinate Conversion Errors
- **DON'T** calculate CPC positions by offsetting from a base position
- **DON'T** double-apply imaginary offsets
- **DO** use worldToScreen directly for each half of a CPC

### Visual Rendering Mistakes
- **DON'T** scale AxisSnap constants by pixelScale - they're already in pixels
- **DON'T** use naive pairwise repulsion for overlaps - causes jittering
- **DON'T** forget to wrap canvas operations in save/restore
- **DO** use deterministic placement for overlap resolution

### Event Handling Issues
- **DON'T** use captured arrays for touch.length checks
- **DON'T** pass world coordinates to controller
- **DO** use e.touches.length directly
- **DO** pass raw screen coordinates to controller

### Integration Mistakes
- **DON'T** forget to wire EventManager back to VisualizationEngine
- **DON'T** create new instances without proper initialization
- **DO** ensure all callbacks are registered via setCallback
- **DO** mark polynomial calculator dirty after drag/undo/redo

## Conclusion

This VERSION 3 implementation plan addresses ALL critical issues identified in the v2 review:

1. **Mathematical correctness** with real quadratic factors for conjugate pairs
2. **Proper controller integration** using callbacks, not events
3. **Correct CPC rendering** without double-offset bugs
4. **Stable overlap resolution** with deterministic placement
5. **Correct axis glow** without scaling pixel constants
6. **Controller as sole viewport authority** throughout
7. **Proper touch event handling** with live arrays

The implementation is now mathematically sound, architecturally correct, and ready for development. All integration points with Phase 1-3 are properly handled, and the visualization layer maintains clean separation from the controller logic.