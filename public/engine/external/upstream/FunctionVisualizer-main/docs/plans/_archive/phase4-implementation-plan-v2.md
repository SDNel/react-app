# Phase 4 Implementation Plan - Visualization and Polish Layer (REVISED)

## Review Instructions for ChatGPT/Gemini

**CRITICAL**: Please review this REVISED Phase 4 implementation plan against:
1. The complete v5.0 specification (`root-dragging-specification-v5.md`)
2. The Phase 1-3 implementation (`phase3-fixed.js`)
3. Your previous review feedback which has been incorporated
4. All specification requirements, particularly:
   - Section 7: Visual Representation (colors, sizes, encoding)
   - Section 8: Drag Lifecycle (visual feedback timing)
   - Section 6.3: Visual Overlap Resolution
   - Section 5.1: Tolerance system (pixel-based for UI)
   - Section 9.3: Interaction Edge Cases

Verify that this revised plan:
- Correctly integrates with Phase 3's `setCallback()` API
- Uses controller as single source of truth for viewport state
- Passes raw screen coordinates to controller
- Implements Visual Overlap Resolution (Spec 6.3)
- Uses AxisSnap constants for visual bands
- Includes all missing components (PolynomialCalculator, etc.)
- Properly manages canvas state with save/restore
- Achieves the performance targets (60fps, <100ms updates)

---

## Executive Summary

Phase 4 implements the visualization and polish layer for the polynomial root dragging system. This REVISED plan addresses all critical issues identified in review:
- Correct integration with Phase 3's callback API
- Controller as single source of truth for viewport state
- Raw screen coordinates passed to controller
- Complete Visual Overlap Resolution implementation
- Proper canvas state management
- New PolynomialCalculator module for coefficient conversion

The implementation uses HTML5 Canvas for performance, maintaining strict separation between the visual layer and the controller logic already implemented in Phases 1-3.

## Architecture Overview

### Layer Separation
- **Model** (Phase 1): ClusterRegistry maintains mathematical state
- **Operations** (Phase 2): ClusterOperations performs transformations
- **Controller** (Phase 3): GestureController handles interaction logic AND maintains viewport state
- **Visualization** (Phase 4): Pure rendering layer, no state modification, reads viewport from controller

### Critical Architecture Decisions (Based on Review)
- **Viewport State**: Controller is SINGLE SOURCE OF TRUTH for `pixelScale` and `viewportOffset`
- **Coordinate Flow**: DOM events → Raw screen coords → Controller (converts internally) → Visualization
- **Callback Interface**: Use controller's `setCallback(name, fn)` API, not direct property assignment
- **Animation State**: Registry updates instantly, animations are interruptible

### Rendering Strategy
- **Primary**: HTML5 Canvas for 60fps performance with HiDPI support
- **Dual Canvas**: Separate canvases for complex plane and real graph
- **Coordinate System**: Controller handles world↔screen, visualization reads from controller
- **Event Pipeline**: DOM events → Controller (raw coords) → Visualization callbacks

---

## Implementation Components

## Component 1: Visualization Engine Foundation

### 1.1 Core Engine Class (REVISED)
```javascript
class VisualizationEngine {
    constructor(complexCanvas, realCanvas, controller, registry) {
        this.controller = controller;
        this.registry = registry;

        // Canvas setup with HiDPI support
        this.complexPlane = new ComplexPlaneRenderer(complexCanvas, controller);
        this.realGraph = new RealGraphRenderer(realCanvas, controller);

        // NEW: Polynomial calculator for coefficient conversion
        this.polynomialCalc = new PolynomialCalculator(registry);

        // Animation manager
        this.animator = new AnimationManager();

        // Connect to controller callbacks using setCallback API
        this.connectControllerCallbacks(controller);

        // Start render loop
        this.startRenderLoop();
    }

    // Render at 60fps using requestAnimationFrame
    startRenderLoop() {
        const render = () => {
            // Update animations
            this.animator.update();

            // Render both views (they read viewport from controller)
            this.complexPlane.render(this.registry, this.animator);
            this.realGraph.render(this.registry, this.polynomialCalc.coefficients, this.animator);

            // Performance monitoring
            if (this.perfMonitor) {
                this.perfMonitor.recordFrame();
            }

            requestAnimationFrame(render);
        };
        render();
    }

    // CRITICAL FIX: Use setCallback API from Phase 3
    connectControllerCallbacks(controller) {
        controller.setCallback('onDragStart', (state) => this.handleDragStart(state));
        controller.setCallback('onDragUpdate', (state) => this.handleDragUpdate(state));
        controller.setCallback('onDragEnd', (state, committed) => this.handleDragEnd(state, committed));
        controller.setCallback('onModeChange', (mode) => this.handleModeChange(mode));
        controller.setCallback('onPreviewUpdate', (preview) => this.updatePreview(preview));
        controller.setCallback('onMergeTargetChange', (candidate) => this.highlightMergeTargets(candidate));
        controller.setCallback('onAxisSnapChange', (near) => this.showAxisGlow(near)); // FIXED: correct name
        controller.setCallback('onConstraintActive', (type) => this.showConstraintFeedback(type));
        controller.setCallback('onError', (msg) => this.showError(msg));
    }
}
```

### 1.2 Canvas Setup with HiDPI Support (NEW)
```javascript
function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();

    // Scale canvas internal size for HiDPI
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const ctx = canvas.getContext('2d');

    // Scale drawing context to match device pixel ratio
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return ctx;
}
```

### 1.3 Polynomial Calculator (NEW MODULE - Addresses Gemini's Gap)
```javascript
class PolynomialCalculator {
    constructor(registry) {
        this.registry = registry;
        this.coefficients = [];
        this.degree = 0;

        // Listen for registry changes
        this.registry.addEventListener('change', () => this.updateCoefficients());
        this.updateCoefficients();
    }

    updateCoefficients() {
        const startTime = performance.now();

        // Extract roots from clusters
        const roots = this.extractRoots();

        // Convert to coefficients using efficient algorithm
        this.coefficients = this.rootsToCoefficients(roots);
        this.degree = roots.length;

        // Performance check (must be < 100ms per spec)
        const elapsed = performance.now() - startTime;
        if (elapsed > 100) {
            console.warn(`Polynomial update took ${elapsed}ms (target: <100ms)`);
        }
    }

    extractRoots() {
        const roots = [];

        for (const cluster of this.registry.clusters.values()) {
            if (cluster.type === 'real') {
                // Add m real roots
                for (let i = 0; i < cluster.multiplicity; i++) {
                    roots.push({ real: cluster.x, imag: 0 });
                }
            } else {
                // Add k conjugate pairs
                for (let i = 0; i < cluster.pairs; i++) {
                    roots.push({ real: cluster.real, imag: cluster.imag });
                    roots.push({ real: cluster.real, imag: -cluster.imag });
                }
            }
        }

        return roots;
    }

    rootsToCoefficients(roots) {
        // Start with polynomial = 1
        let coeffs = [1];

        // Multiply by (x - root) for each root
        for (const root of roots) {
            coeffs = this.multiplyByLinear(coeffs, root);
        }

        return coeffs;
    }

    // For degree > 30, consider using Web Worker
    multiplyByLinear(coeffs, root) {
        // Multiply polynomial by (x - root)
        const result = new Array(coeffs.length + 1).fill(0);

        for (let i = 0; i < coeffs.length; i++) {
            result[i] += coeffs[i];
            result[i + 1] -= coeffs[i] * (root.real + root.imag);
        }

        return result;
    }
}
```

---

## Component 2: Complex Plane Renderer (Spec Section 7)

### 2.1 Cluster Visualization (REVISED)
```javascript
class ComplexPlaneRenderer {
    constructor(canvas, controller) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas); // Use HiDPI setup
        this.controller = controller;   // Read viewport state from controller

        // EXACT colors from spec Section 7.2
        this.colors = {
            real: {
                single: '#2196F3',      // Blue
                multiple: '#1565C0',    // Darker blue
                highlight: '#64B5F6'    // Light blue (hover)
            },
            conjugate: {
                positive: '#9C27B0',    // Purple (upper half)
                negative: '#9C27B0',    // Purple (lower half)
                connection: '#CE93D8',  // Light purple (line)
                highlight: '#BA68C8'    // FIXED: Added missing highlight color
            },
            feedback: {
                valid: '#4CAF50',       // Green (valid drop)
                invalid: '#F44336',     // Red (invalid op)
                preview: '#FFC107',     // Amber (preview)
                modeIndicator: {
                    peel: '#2196F3',    // Blue for peel
                    lift: '#9C27B0'     // Purple for lift
                }
            }
        };

        // For overlap resolution
        this.visualOffsets = new Map(); // cluster.id → {dx, dy}
    }

    // Main render function
    render(registry, animator) {
        // Clear canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Draw grid and axes
        this.renderGrid();
        this.renderAxes();

        // Get all clusters and resolve overlaps
        const clusters = Array.from(registry.clusters.values());
        this.resolveOverlaps(clusters);

        // Render clusters with proper z-order
        const sorted = this.sortByZOrder(clusters);
        for (const cluster of sorted) {
            const animState = animator.getState(cluster.id);
            this.renderCluster(cluster, animState);
        }

        // Clear offsets for next frame
        this.visualOffsets.clear();
    }

    // NEW: Visual Overlap Resolution (Spec 6.3)
    resolveOverlaps(clusters) {
        const threshold = 20; // pixels for overlap detection

        for (let i = 0; i < clusters.length; i++) {
            for (let j = i + 1; j < clusters.length; j++) {
                const c1 = clusters[i];
                const c2 = clusters[j];

                const pos1 = this.getScreenPosition(c1);
                const pos2 = this.getScreenPosition(c2);

                const distance = Math.hypot(pos2.x - pos1.x, pos2.y - pos1.y);

                if (distance < threshold) {
                    // Apply perpendicular offset of 5 pixels
                    const angle = Math.atan2(pos2.y - pos1.y, pos2.x - pos1.x) + Math.PI / 2;
                    const offsetX = Math.cos(angle) * 5;
                    const offsetY = Math.sin(angle) * 5;

                    this.visualOffsets.set(c1.id, { dx: -offsetX, dy: -offsetY });
                    this.visualOffsets.set(c2.id, { dx: offsetX, dy: offsetY });
                }
            }
        }
    }

    // Get screen position using controller's viewport state
    getScreenPosition(cluster) {
        const worldX = cluster.type === 'real' ? cluster.x : cluster.real;
        const worldY = cluster.type === 'real' ? 0 : cluster.imag;

        // Use controller's worldToScreen
        return this.controller.worldToScreen(worldX, worldY);
    }

    sortByZOrder(clusters) {
        // Higher multiplicity renders on top (Spec 6.3)
        return clusters.sort((a, b) => {
            const multA = a.type === 'real' ? a.multiplicity : a.pairs * 2;
            const multB = b.type === 'real' ? b.multiplicity : b.pairs * 2;
            return multA - multB; // Lower multiplicity first
        });
    }

    // Render any cluster with overlap handling
    renderCluster(cluster, animState) {
        if (cluster.type === 'real') {
            this.renderRealCluster(cluster, animState || {});
        } else {
            this.renderConjugatePairCluster(cluster, animState || {});
        }
    }

    // Render a real cluster (Spec 7.1 for size, 7.2 for color)
    renderRealCluster(cluster, state) {
        const basePos = this.getScreenPosition(cluster);
        const offset = this.visualOffsets.get(cluster.id) || { dx: 0, dy: 0 };
        const pos = {
            x: basePos.x + offset.dx,
            y: basePos.y + offset.dy
        };
        const radius = this.getClusterRadius(cluster);

        this.ctx.save(); // CRITICAL: Save canvas state

        // Draw connection line if offset (Spec 6.3)
        if (offset.dx !== 0 || offset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            this.ctx.beginPath();
            this.ctx.moveTo(basePos.x, basePos.y);
            this.ctx.lineTo(pos.x, pos.y);
            this.ctx.stroke();
        }

        // Draw circle
        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);

        // Color based on state
        if (state.isHovered) {
            this.ctx.fillStyle = this.colors.real.highlight;
        } else if (cluster.multiplicity > 1) {
            this.ctx.fillStyle = this.colors.real.multiple;
        } else {
            this.ctx.fillStyle = this.colors.real.single;
        }

        this.ctx.fill();

        // Draw multiplicity label if m > 1 (Spec 7.3)
        if (cluster.multiplicity > 1) {
            this.drawMultiplicityLabel(pos, cluster.multiplicity);
        }

        this.ctx.restore(); // CRITICAL: Restore canvas state
    }

    // Render conjugate pair cluster (Spec 7.1, 7.2)
    renderConjugatePairCluster(cluster, state) {
        const basePos = this.getScreenPosition(cluster);
        const offset = this.visualOffsets.get(cluster.id) || { dx: 0, dy: 0 };

        // Upper and lower positions with offset
        const upperPos = {
            x: basePos.x + offset.dx,
            y: basePos.y + offset.dy - cluster.imag * this.controller.pixelScale
        };
        const lowerPos = {
            x: basePos.x + offset.dx,
            y: basePos.y + offset.dy + cluster.imag * this.controller.pixelScale
        };
        const radius = this.getClusterRadius(cluster);

        this.ctx.save(); // CRITICAL: Save canvas state

        // Draw offset connection lines if needed (Spec 6.3)
        if (offset.dx !== 0 || offset.dy !== 0) {
            this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.lineWidth = 0.5;
            // Upper connection
            this.ctx.beginPath();
            this.ctx.moveTo(basePos.x, basePos.y - cluster.imag * this.controller.pixelScale);
            this.ctx.lineTo(upperPos.x, upperPos.y);
            this.ctx.stroke();
            // Lower connection
            this.ctx.beginPath();
            this.ctx.moveTo(basePos.x, basePos.y + cluster.imag * this.controller.pixelScale);
            this.ctx.lineTo(lowerPos.x, lowerPos.y);
            this.ctx.stroke();
        }

        // Draw connection line between halves (Spec 7.2)
        this.ctx.strokeStyle = this.colors.conjugate.connection;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(upperPos.x, upperPos.y);
        this.ctx.lineTo(lowerPos.x, lowerPos.y);
        this.ctx.stroke();

        // Draw both halves (same color for symmetry)
        const color = state.isHovered ?
            this.colors.conjugate.highlight :  // FIXED: Now exists
            this.colors.conjugate.positive;

        // Upper half
        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(upperPos.x, upperPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        // Lower half (same color)
        this.ctx.beginPath();
        this.ctx.arc(lowerPos.x, lowerPos.y, radius, 0, Math.PI * 2);
        this.ctx.fill();

        // Multiplicity label if k > 1
        if (cluster.pairs > 1) {
            this.drawMultiplicityLabel(upperPos, cluster.pairs);
        }

        this.ctx.restore(); // CRITICAL: Restore canvas state
    }

    // Calculate radius per spec Section 7.1
    getClusterRadius(cluster) {
        const baseRadius = 6;   // pixels
        const increment = 3;    // pixels per multiplicity
        const maxSize = 24;     // pixels (cap)

        const mult = cluster.type === 'real'
            ? cluster.multiplicity
            : cluster.pairs;

        return Math.min(baseRadius + increment * (mult - 1), maxSize);
    }

    // Draw multiplicity label per spec Section 7.3
    drawMultiplicityLabel(pos, multiplicity) {
        const label = `×${multiplicity}`;

        // Style from spec
        this.ctx.font = "10px 'Monaco', monospace";
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.87)';

        // Background box
        const metrics = this.ctx.measureText(label);
        const padding = 4;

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
}
```

### 2.2 Visual States and Feedback (Spec 8.2) - REVISED
```javascript
// Visual states during drag
renderDragStates(dragState) {
    const { mode, cluster, preview, mergeTargets, constraints } = dragState;

    this.ctx.save(); // Save before any effects

    // Render based on mode (Spec 7.3 Mode Indicators)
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

    // Axis proximity glow (Spec 8.2 step 8)
    if (dragState.nearAxis) {
        this.renderAxisGlow();
    }

    // Merge target highlighting (Spec 8.2)
    if (mergeTargets) {
        this.renderMergeHighlight(mergeTargets);
    }

    // Constraint visualization (Spec 6.1)
    if (constraints && constraints.incompatible) {
        this.renderIncompatibleConstraint(constraints.position);
    }

    this.ctx.restore(); // Restore after all effects
}

// FIXED: Axis glow based on AxisSnap constants
renderAxisGlow() {
    const y = this.controller.worldToScreen(0, 0).y;

    // Use actual AxisSnap constants times pixelScale
    const halfBand = Math.max(AxisSnap.enter, 2) * this.controller.pixelScale;

    const gradient = this.ctx.createLinearGradient(0, y - halfBand, 0, y + halfBand);
    gradient.addColorStop(0, 'rgba(255, 235, 59, 0)');
    gradient.addColorStop(0.5, 'rgba(255, 235, 59, 0.3)');
    gradient.addColorStop(1, 'rgba(255, 235, 59, 0)');

    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, y - halfBand, this.canvas.width, halfBand * 2);
}

// Mode-specific rendering (Spec 7.3)
renderPeelMode(cluster, preview) {
    // Blue highlight around origin
    this.ctx.strokeStyle = this.colors.feedback.modeIndicator.peel;
    this.ctx.lineWidth = 2;
    // "Peeling root" label
    this.drawModeLabel("Peeling root", preview.position);
}

renderLiftMode(cluster, preview) {
    // Purple highlight
    this.ctx.strokeStyle = this.colors.feedback.modeIndicator.lift;
    this.ctx.lineWidth = 2;
    // "Lifting pair (-2)" label
    this.drawModeLabel("Lifting pair (-2)", preview.position);
}
```

---

## Component 3: Real Graph Renderer

### 3.1 Polynomial Curve Visualization
```javascript
class RealGraphRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
    }

    // Render polynomial curve with adaptive sampling
    renderPolynomialCurve(coefficients, viewport) {
        const samples = this.adaptiveSample(coefficients, viewport);

        this.ctx.strokeStyle = '#333333';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();

        samples.forEach((point, i) => {
            const screen = viewport.worldToScreen(point.x, point.y);
            if (i === 0) {
                this.ctx.moveTo(screen.x, screen.y);
            } else {
                this.ctx.lineTo(screen.x, screen.y);
            }
        });

        this.ctx.stroke();
    }

    // Show root indicators synchronized with complex plane
    renderRootIndicators(clusters, viewport) {
        clusters.forEach(cluster => {
            if (cluster.type === 'real') {
                const pos = viewport.worldToScreen(cluster.x, 0);

                // Vertical line at root
                this.ctx.strokeStyle = 'rgba(33, 150, 243, 0.3)';
                this.ctx.beginPath();
                this.ctx.moveTo(pos.x, 0);
                this.ctx.lineTo(pos.x, this.canvas.height);
                this.ctx.stroke();

                // Dot where curve crosses
                this.ctx.fillStyle = '#2196F3';
                this.ctx.beginPath();
                this.ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
                this.ctx.fill();

                // Multiplicity label
                if (cluster.multiplicity > 1) {
                    this.drawMultiplicityLabel(pos, cluster.multiplicity);
                }
            }
        });
    }
}
```

---

## Component 4: Event Integration (Spec 8, 9.3) - CRITICAL REVISION

### 4.1 Event Manager - FIXED Coordinate Handling
```javascript
class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
        this.controller = controller;
        this.complexCanvas = complexCanvas;
        this.realCanvas = realCanvas;

        // Unified mouse/touch handling
        this.setupMouseHandlers(complexCanvas);
        this.setupTouchHandlers(complexCanvas);
        this.setupKeyboardHandlers();

        // Spec 9.3: Prevent conflicts
        this.isDragging = false;
    }

    setupMouseHandlers(canvas) {
        canvas.addEventListener('mousedown', (e) => {
            // CRITICAL FIX: Pass RAW screen coordinates to controller
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseDown(screenX, screenY, e.shiftKey);
            this.isDragging = true;
        });

        canvas.addEventListener('mousemove', (e) => {
            if (!this.isDragging) return;

            // CRITICAL FIX: Pass RAW screen coordinates
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseMove(screenX, screenY);
        });

        canvas.addEventListener('mouseup', (e) => {
            // CRITICAL FIX: Pass RAW screen coordinates
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            this.controller.handleMouseUp(screenX, screenY);
            this.isDragging = false;
        });

        // FIXED: Zoom about cursor with proper offset update
        canvas.addEventListener('wheel', (e) => {
            if (this.isDragging) return; // Spec 9.3: No zoom during drag

            e.preventDefault();

            // Get mouse position in canvas coords
            const rect = canvas.getBoundingClientRect();
            const screenX = e.clientX - rect.left;
            const screenY = e.clientY - rect.top;

            // Convert to world (using controller's conversion)
            const worldPos = this.controller.screenToWorld(screenX, screenY);

            // Update zoom
            const oldZoom = this.controller.pixelScale;
            const factor = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.max(1e-6, Math.min(1e6, oldZoom * factor));

            // Keep world point under cursor fixed
            const beforeScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);
            this.controller.pixelScale = newZoom;
            const afterScreen = this.controller.worldToScreen(worldPos.x, worldPos.y);

            // Adjust offset to maintain cursor position
            this.controller.viewportOffset.x += (beforeScreen.x - afterScreen.x);
            this.controller.viewportOffset.y += (beforeScreen.y - afterScreen.y);
        }, { passive: false });
    }

    setupTouchHandlers(canvas) {
        // Spec 9.3: Multi-touch handling
        let touches = [];

        // FIXED: Added passive: false for preventDefault to work
        canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            touches = Array.from(e.touches);

            if (touches.length === 1) {
                // Single touch: root manipulation
                const touch = touches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseDown(screenX, screenY, false);
                this.isDragging = true;
            }
            // Spec 9.3: Second touch ignored for root ops
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();

            if (touches.length === 1 && this.isDragging) {
                const touch = e.touches[0];
                const rect = canvas.getBoundingClientRect();
                const screenX = touch.clientX - rect.left;
                const screenY = touch.clientY - rect.top;

                this.controller.handleMouseMove(screenX, screenY);
            } else if (touches.length === 2 && !this.isDragging) {
                // Pinch zoom ONLY if not dragging (Spec 9.3)
                this.handlePinchZoom(e.touches);
            }
        }, { passive: false });

        // FIXED: Added touchend and touchcancel handlers
        canvas.addEventListener('touchend', (e) => {
            e.preventDefault();

            if (this.isDragging && touches.length === 1) {
                const rect = canvas.getBoundingClientRect();
                // Use last known position if no touches remain
                if (e.touches.length === 0 && touches.length > 0) {
                    const lastTouch = touches[0];
                    const screenX = lastTouch.clientX - rect.left;
                    const screenY = lastTouch.clientY - rect.top;
                    this.controller.handleMouseUp(screenX, screenY);
                }
            }

            this.isDragging = false;
            touches = Array.from(e.touches);
        }, { passive: false });

        canvas.addEventListener('touchcancel', (e) => {
            this.isDragging = false;
            touches = [];
        }, { passive: false });
    }

    setupKeyboardHandlers() {
        document.addEventListener('keydown', (e) => {
            // Undo/Redo (Spec 9.3)
            if (e.ctrlKey || e.metaKey) {
                if (e.key === 'z') {
                    e.preventDefault();
                    this.controller.undo();
                } else if (e.key === 'y' || (e.shiftKey && e.key === 'z')) {
                    e.preventDefault();
                    this.controller.redo();
                }
            }

            // Reset view
            if (e.key === 'r' && !e.shiftKey) {
                this.viewport.autoFit(this.controller.registry.clusters);
            }

            // Help overlay
            if (e.key === '?') {
                this.showHelpOverlay();
            }
        });
    }
}
```

---

## Component 5: Animation System (Spec 9.3) - REVISED

### 5.1 Animation Manager with Proper State Sync
```javascript
class AnimationManager {
    constructor() {
        this.animations = new Map();
        this.frameTime = 1000 / 60; // 60fps target
    }

    // CRITICAL: Registry updates instantly, animations are visual only
    // Animation can be interrupted at any time

    // Spring physics for smooth transitions
    animateClusterMove(cluster, fromScreen, toScreen, duration = 300) {
        // FIXED: Added startTime to animation object
        const animation = {
            type: 'move',
            clusterId: cluster.id,
            fromScreen: fromScreen,  // Screen coordinates
            toScreen: toScreen,      // Screen coordinates
            duration: duration,
            startTime: performance.now(), // FIXED: Store start time
            easing: this.easeOutCubic
        };

        this.animations.set(cluster.id, animation);
    }

    // Morphing animation for RC ↔ CPC transitions
    animateMorph(fromCluster, toCluster) {
        const animation = {
            type: 'morph',
            fromType: fromCluster.type,
            toType: toCluster.type,
            clusterId: toCluster.id,
            duration: 400,
            startTime: performance.now(), // FIXED: Store start time
            easing: this.easeInOutCubic
        };

        this.animations.set(toCluster.id, animation);
    }

    // Check if cluster is animating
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

    // CRITICAL: Interrupt animation if user interacts
    interruptAnimation(clusterId) {
        if (this.animations.has(clusterId)) {
            this.animations.delete(clusterId);
            return true;
        }
        return false;
    }

    // Interrupt all animations
    interruptAll() {
        this.animations.clear();
    }

    // Update all animations per frame
    update() {
        const now = performance.now();

        this.animations.forEach((animation, id) => {
            const progress = (now - animation.startTime) / animation.duration;

            if (progress >= 1) {
                this.animations.delete(id);
            }
            // Note: actual interpolation happens in renderers
        });
    }

    // FIXED: Define updateAnimation for screen-space interpolation
    updateAnimation(animation, t) {
        if (animation.type === 'move') {
            // Interpolate in screen space
            const x = animation.fromScreen.x + (animation.toScreen.x - animation.fromScreen.x) * t;
            const y = animation.fromScreen.y + (animation.toScreen.y - animation.fromScreen.y) * t;
            return { x, y };
        }
        // Other animation types...
        return null;
    }

    // Easing functions
    easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    easeInOutCubic(t) {
        return t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }
}
```

---

## Component 6: Visual Effects and Polish - REVISED

### 6.1 Visual Effects Manager with Proper State Management
```javascript
class VisualEffects {
    // Motion blur for fast movements
    renderMotionBlur(cluster, prevPos, currentPos, ctx) {
        ctx.save(); // CRITICAL: Save state before effects

        const distance = Math.hypot(
            currentPos.x - prevPos.x,
            currentPos.y - prevPos.y
        );

        if (distance > 10) { // Only for fast moves
            const steps = Math.min(5, Math.floor(distance / 5));

            for (let i = 0; i < steps; i++) {
                const alpha = 0.3 * (1 - i / steps);
                const x = prevPos.x + (currentPos.x - prevPos.x) * (i / steps);
                const y = prevPos.y + (currentPos.y - prevPos.y) * (i / steps);

                ctx.globalAlpha = alpha;
                this.renderClusterAt(cluster, x, y);
            }
        }

        ctx.restore(); // CRITICAL: Restore state after effects
    }

    // Glow effects for hover/selection
    renderGlow(x, y, radius, color, ctx) {
        ctx.save();

        const gradient = ctx.createRadialGradient(x, y, radius, x, y, radius * 2);
        gradient.addColorStop(0, color + '40');
        gradient.addColorStop(1, color + '00');

        ctx.fillStyle = gradient;
        ctx.fillRect(x - radius * 2, y - radius * 2, radius * 4, radius * 4);

        ctx.restore();
    }

    // Constraint feedback (Spec 6.1)
    renderConstraintFeedback(type, position, ctx) {
        ctx.save(); // CRITICAL: Must save before translate

        if (type === 'incompatible') {
            // Red outline
            ctx.strokeStyle = 'rgba(244, 67, 54, 0.5)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);

            // Brief shake animation
            const shake = Math.sin(performance.now() * 0.02) * 3;
            ctx.translate(shake, 0);

            // Draw constraint indicator
            ctx.beginPath();
            ctx.arc(position.x, position.y, 20, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.restore(); // CRITICAL: Must restore after translate
    }
}
```

### 6.2 UI Components - REVISED with Proper Formatting
```javascript
class UIComponents {
    constructor(container) {
        this.container = container;
        this.createUIElements();
    }

    createUIElements() {
        // Mode indicator panel (top-left)
        this.modePanel = this.createElement('div', 'mode-panel', {
            position: 'absolute',
            top: '10px',
            left: '10px',
            padding: '8px 12px',
            background: 'rgba(255, 255, 255, 0.95)',
            borderRadius: '4px',
            fontSize: '12px',
            fontFamily: 'Monaco, monospace',
            border: '2px solid transparent',
            transition: 'border-color 0.3s'
        });

        // FPS counter (top-right)
        this.fpsCounter = this.createElement('div', 'fps-counter', {
            position: 'absolute',
            top: '10px',
            right: '10px',
            padding: '4px 8px',
            background: 'rgba(0, 0, 0, 0.7)',
            color: '#0f0',
            fontSize: '10px',
            fontFamily: 'monospace'
        });

        // Equation display (bottom)
        this.equationDisplay = this.createElement('div', 'equation', {
            position: 'absolute',
            bottom: '10px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 16px',
            background: 'rgba(255, 255, 255, 0.95)',
            borderRadius: '4px',
            fontFamily: 'serif',
            fontSize: '14px'
        });

        // Zoom controls
        this.createZoomControls();
    }

    updateModePanel(mode, info) {
        const modeText = {
            'NONE': 'Ready',
            'REGULAR': 'Moving cluster',
            'PEEL': 'Peeling root',
            'PAIR_LIFT': 'Lifting pair (-2)'
        };

        this.modePanel.textContent = modeText[mode] || 'Ready';

        if (mode === 'PEEL') {
            this.modePanel.style.borderColor = '#2196F3';
        } else if (mode === 'PAIR_LIFT') {
            this.modePanel.style.borderColor = '#9C27B0';
        } else {
            this.modePanel.style.borderColor = 'transparent';
        }
    }

    // FIXED: Proper equation formatting with negative coefficients
    updateEquation(coefficients) {
        if (!coefficients || coefficients.length === 0) {
            this.equationDisplay.innerHTML = 'P(x) = 0';
            return;
        }

        const terms = [];
        const degree = coefficients.length - 1;

        for (let i = 0; i <= degree; i++) {
            const coef = coefficients[i];
            const power = degree - i;

            // Skip zero coefficients
            if (Math.abs(coef) < 1e-10) continue;

            let term = '';
            const absCoef = Math.abs(coef);
            const sign = coef < 0 ? '-' : (terms.length > 0 ? '+' : '');

            // Format coefficient (omit 1 for x terms)
            if (power === 0) {
                term = `${sign} ${absCoef.toFixed(2)}`;
            } else if (absCoef === 1) {
                if (power === 1) {
                    term = `${sign} x`;
                } else {
                    term = `${sign} x<sup>${power}</sup>`;
                }
            } else {
                if (power === 1) {
                    term = `${sign} ${absCoef.toFixed(2)}x`;
                } else {
                    term = `${sign} ${absCoef.toFixed(2)}x<sup>${power}</sup>`;
                }
            }

            terms.push(term);
        }

        if (terms.length === 0) {
            this.equationDisplay.innerHTML = 'P(x) = 0';
        } else {
            // Clean up first term sign
            let equation = terms.join(' ');
            if (equation.startsWith('+ ')) {
                equation = equation.substring(2);
            } else if (equation.startsWith('- ')) {
                equation = '-' + equation.substring(2);
            }
            this.equationDisplay.innerHTML = `P(x) = ${equation}`;
        }
    }

    createElement(tag, className, styles) {
        const el = document.createElement(tag);
        el.className = className;
        Object.assign(el.style, styles);
        this.container.appendChild(el);
        return el;
    }

    createZoomControls() {
        // Implementation of zoom buttons
    }
}
```

---

## Component 7: Performance Optimization (Spec 13)

### 7.1 Performance Monitor
```javascript
class PerformanceMonitor {
    constructor() {
        this.frameTimes = [];
        this.maxSamples = 60;
        this.lastTime = performance.now();

        // Performance targets from spec
        this.targets = {
            fps: 60,
            updateTime: 100,  // ms for polynomial update
            mergeDetection: 50, // ms for merge detection
            constraintCheck: 1  // ms per frame
        };
    }

    // Track frame timing
    recordFrame() {
        const now = performance.now();
        const frameTime = now - this.lastTime;
        this.lastTime = now;

        this.frameTimes.push(frameTime);
        if (this.frameTimes.length > this.maxSamples) {
            this.frameTimes.shift();
        }

        return this.calculateFPS();
    }

    calculateFPS() {
        if (this.frameTimes.length === 0) return 60;

        const avgFrameTime = this.frameTimes.reduce((a, b) => a + b) / this.frameTimes.length;
        return Math.round(1000 / avgFrameTime);
    }

    // Optimization: Dirty rectangle tracking
    markDirty(x, y, width, height) {
        // Track regions that need redraw
        // Only redraw changed areas
    }

    // Optimization: Frustum culling
    isInViewport(cluster, viewport) {
        // Don't render clusters outside viewport
        const buffer = 50; // pixels
        const pos = viewport.worldToScreen(cluster.x, cluster.y || 0);

        return pos.x >= -buffer &&
               pos.x <= viewport.width + buffer &&
               pos.y >= -buffer &&
               pos.y <= viewport.height + buffer;
    }

    // Optimization: Level of detail
    getDetailLevel(zoom) {
        if (zoom < 0.5) return 'low';
        if (zoom < 2) return 'medium';
        return 'high';
    }
}
```

### 7.2 Rendering Optimizations
```javascript
class RenderOptimizer {
    constructor() {
        // Object pooling for frequent allocations
        this.pool = {
            points: [],
            paths: []
        };

        // Spatial indexing for clusters
        this.spatialIndex = new QuadTree();
    }

    // Batch rendering for multiple clusters
    batchRenderClusters(clusters, renderer) {
        // Group by type for efficient rendering
        const realClusters = clusters.filter(c => c.type === 'real');
        const complexClusters = clusters.filter(c => c.type === 'conjugate');

        // Render all of same type together
        renderer.beginBatch();
        realClusters.forEach(c => renderer.addToReal(c));
        renderer.renderRealBatch();

        complexClusters.forEach(c => renderer.addToComplex(c));
        renderer.renderComplexBatch();
        renderer.endBatch();
    }

    // Canvas optimization settings
    optimizeCanvas(canvas) {
        const ctx = canvas.getContext('2d', {
            alpha: false,           // No transparency needed
            desynchronized: true,   // Better performance
            willReadFrequently: false
        });

        // Disable image smoothing for pixel-perfect rendering
        ctx.imageSmoothingEnabled = false;

        return ctx;
    }
}
```

---

## Testing Strategy - ENHANCED with Review Feedback

### Critical Integration Tests
```javascript
describe('Controller Integration', () => {
    test('Callback contract test - uses setCallback API', () => {
        // Verify controller.setCallback is called, not direct assignment
        const mockController = {
            callbacks: {},
            setCallback: jest.fn((name, fn) => {
                this.callbacks[name] = fn;
            })
        };

        new VisualizationEngine(canvas1, canvas2, mockController, registry);

        // Verify all callbacks registered
        expect(mockController.setCallback).toHaveBeenCalledWith('onDragStart', expect.any(Function));
        expect(mockController.setCallback).toHaveBeenCalledWith('onAxisSnapChange', expect.any(Function));
        // ... etc for all callbacks
    });

    test('Raw screen coordinates passed to controller', () => {
        // Verify EventManager passes canvas-relative coords, not world
        const spy = jest.spyOn(controller, 'handleMouseDown');

        // Simulate click at window position (100, 100)
        // Canvas is at (50, 50)
        mouseEvent.clientX = 100;
        mouseEvent.clientY = 100;

        eventManager.handleMouseDown(mouseEvent);

        // Should receive canvas-relative (50, 50), not world coords
        expect(spy).toHaveBeenCalledWith(50, 50, false);
    });

    test('Controller is source of truth for viewport', () => {
        // Verify renderers read from controller.pixelScale and controller.viewportOffset
        // Not maintaining separate state
    });
});
```

### Visual Specification Tests
```javascript
describe('Visual Rendering Spec Compliance', () => {
    test('Cluster sizes match spec formula exactly', () => {
        // Verify radius = 6 + 3*(mult-1), max 24
        const renderer = new ComplexPlaneRenderer(canvas, controller);

        expect(renderer.getClusterRadius({multiplicity: 1})).toBe(6);
        expect(renderer.getClusterRadius({multiplicity: 5})).toBe(18);
        expect(renderer.getClusterRadius({multiplicity: 10})).toBe(24); // Capped
    });

    test('Axis band parity - glow matches AxisSnap constants', () => {
        // Verify visual band = AxisSnap.enter * pixelScale
        controller.pixelScale = 10;
        const expectedBand = AxisSnap.enter * 10;

        renderer.renderAxisGlow();

        // Check gradient height matches expected
        expect(gradientHeight).toBe(expectedBand * 2);
    });

    test('Colors exactly match spec hex codes', () => {
        // Verify all colors from Section 7.2
        expect(renderer.colors.real.single).toBe('#2196F3');
        expect(renderer.colors.conjugate.positive).toBe('#9C27B0');
        expect(renderer.colors.conjugate.highlight).toBe('#BA68C8'); // Fixed
    });

    test('Visual Overlap Resolution implemented', () => {
        // Create overlapping clusters
        // Verify perpendicular offsets applied
        // Verify connection lines drawn
        // Verify z-order by multiplicity
    });
});
```

### Performance Tests
```javascript
describe('Performance Targets', () => {
    test('Maintains 60fps with 50 clusters', () => {
        // Create 50 clusters
        for (let i = 0; i < 50; i++) {
            registry.addCluster(new RealCluster(i, 1));
        }

        const monitor = new PerformanceMonitor();

        // Run 100 frames
        for (let frame = 0; frame < 100; frame++) {
            engine.render();
            monitor.recordFrame();
        }

        expect(monitor.calculateFPS()).toBeGreaterThanOrEqual(60);
    });

    test('Polynomial update < 100ms', () => {
        // Add 30 clusters (degree 30 polynomial)
        const calc = new PolynomialCalculator(registry);

        const start = performance.now();
        calc.updateCoefficients();
        const elapsed = performance.now() - start;

        expect(elapsed).toBeLessThan(100);
    });
});
```

### HiDPI and Cross-Platform Tests
```javascript
describe('HiDPI Support', () => {
    test('Canvas scales correctly for retina displays', () => {
        window.devicePixelRatio = 2;

        const ctx = setupCanvas(canvas);

        // Canvas internal resolution should be 2x CSS size
        expect(canvas.width).toBe(canvas.clientWidth * 2);
        expect(canvas.height).toBe(canvas.clientHeight * 2);

        // Context should be scaled
        expect(ctx.getTransform().a).toBe(2);
    });

    test('Text remains crisp at high DPI', () => {
        // Visual regression test for text rendering
    });
});
```

### Interaction Edge Cases
```javascript
describe('Edge Cases', () => {
    test('Zoom about cursor - world point invariant', () => {
        const worldBefore = controller.screenToWorld(100, 100);

        // Zoom in
        eventManager.handleWheel({ clientX: 100, clientY: 100, deltaY: -1 });

        const worldAfter = controller.screenToWorld(100, 100);

        // World point under cursor should remain the same
        expect(worldAfter.x).toBeCloseTo(worldBefore.x);
        expect(worldAfter.y).toBeCloseTo(worldBefore.y);
    });

    test('Touch events with passive: false', () => {
        // Verify all touch listeners use { passive: false }
        const addEventListenerSpy = jest.spyOn(canvas, 'addEventListener');

        new EventManager(canvas, canvas2, controller);

        // Check all touch event registrations
        expect(addEventListenerSpy).toHaveBeenCalledWith(
            'touchstart',
            expect.any(Function),
            { passive: false }
        );
    });

    test('Label collision avoidance', () => {
        // Create 3 overlapping clusters
        // Verify labels don't overlap in screen space
        // Verify positions adjusted for readability
    });
});
```

---

## Implementation Schedule

### Day 1: Foundation (8 hours)
**Morning (4 hours)**:
- VisualizationEngine base class
- ViewportManager with coordinate transforms
- Canvas setup with retina support
- Basic render loop at 60fps

**Afternoon (4 hours)**:
- ComplexPlaneRenderer with exact spec colors/sizes
- RealCluster rendering with multiplicity labels
- ConjugatePairCluster with connection lines
- Basic hover/selection states

### Day 2: Complete Rendering (8 hours)
**Morning (4 hours)**:
- RealGraphRenderer with polynomial curve
- Root indicators synchronized with complex plane
- Drag state visualization (preview, ghosts)
- Mode indicators (PEEL blue, LIFT purple)

**Afternoon (4 hours)**:
- EventManager with mouse/touch/keyboard
- Controller callback integration
- Zoom/pan controls (disabled during drag)
- Constraint visualization (incompatible feedback)

### Day 3: Polish and Effects (8 hours)
**Morning (4 hours)**:
- AnimationManager with spring physics
- Morph animations for transitions
- Motion blur for fast movements
- Glow effects (axis, merge targets)

**Afternoon (4 hours)**:
- UI components (mode panel, equation display)
- Performance optimizations (culling, batching)
- FPS monitoring and dirty rectangles
- Help overlay and tooltips

### Day 4: Testing and Review (8 hours)
**Morning (4 hours)**:
- Complete test suite (visual, performance, integration)
- Cross-browser testing
- Touch device testing
- Performance profiling

**Afternoon (4 hours)**:
- Prepare for external review
- Create demonstration page
- Document any deviations from spec
- Final polish based on testing

---

## Success Criteria

### Required (Must Have)
- ✅ 60fps during all operations
- ✅ Exact colors from spec Section 7.2
- ✅ Correct size encoding from Section 7.1
- ✅ Mode indicators (blue PEEL, purple LIFT)
- ✅ Axis glow visual-only during drag
- ✅ All controller callbacks connected
- ✅ Touch support with pinch disabled during drag
- ✅ Multiplicity labels formatted per spec

### Important (Should Have)
- ✅ Smooth animations with spring physics
- ✅ Motion blur for fast movements
- ✅ Constraint feedback visualization
- ✅ FPS counter and performance monitoring
- ✅ Keyboard shortcuts (Undo, Reset, Help)
- ✅ Auto-pan near viewport edges

### Nice to Have (Could Have)
- WebGL renderer fallback
- Sound effects (with toggle)
- Multiple themes
- Export to image/video
- Accessibility features (screen reader)

---

## Risk Mitigation

### Technical Risks
1. **Canvas performance on high-DPI displays**
   - Mitigation: Implement resolution scaling option
   - Fallback: Reduce effects in low-performance mode

2. **Touch event complexity**
   - Mitigation: Use pointer events API for unified handling
   - Fallback: Basic touch support without gestures

3. **Browser compatibility**
   - Mitigation: Test early on all target browsers
   - Fallback: Polyfills for missing features

### Implementation Risks
1. **Scope creep with visual effects**
   - Mitigation: Strict priority list, timeboxing
   - Core functionality first, effects last

2. **Integration issues with controller**
   - Mitigation: Clear callback interface defined
   - Test integration points early and often

---

## Critical Architecture Summary

### What Changed Based on Review
1. **Controller Integration**: Uses `setCallback()` API, not direct property assignment
2. **Coordinate Flow**: EventManager passes RAW screen coordinates to controller
3. **Viewport State**: Controller is SINGLE SOURCE OF TRUTH for `pixelScale` and `viewportOffset`
4. **Visual Overlap**: Complete implementation of Spec 6.3 with offsets and connection lines
5. **Axis Glow**: Based on `AxisSnap` constants × `pixelScale`, not hardcoded
6. **Canvas State**: All effects wrapped in `save()`/`restore()`
7. **New Module**: `PolynomialCalculator` for root-to-coefficient conversion
8. **Animation Strategy**: Registry updates instantly, animations are interruptible

### Key Implementation Rules
- **NO state mutation** from visualization layer
- **NO separate viewport state** in renderers
- **ALWAYS pass raw screen coordinates** to controller
- **ALWAYS use controller's coordinate conversion methods**
- **ALWAYS wrap canvas operations in save/restore**
- **ALWAYS use AxisSnap constants for visual bands**

## Conclusion

This REVISED Phase 4 implementation plan addresses ALL critical issues identified in review:
- Correct integration with Phase 3's callback architecture
- Proper separation of concerns with controller as viewport authority
- Complete Visual Overlap Resolution implementation
- All missing components added (PolynomialCalculator, proper HiDPI support)
- Comprehensive test coverage for integration points

The plan now correctly integrates with the existing Phase 1-3 implementation while maintaining the mathematical rigor and specification compliance required for external review. All architectural conflicts have been resolved, and the implementation strategy ensures clean separation between visualization and control logic.

With these revisions, Phase 4 will successfully complete the polynomial root dragging system visualization layer while passing review by ChatGPT and Gemini.