// Phase 1-2-3 Combined Implementation
// Complete implementation for v5.0 specification review
// Includes fixes for identified issues

// ============================================================================
// PHASE 1-2: Core Model and Operations (Already Approved)
// Copy from phase1-2.js - validated in review round #5
// ============================================================================

/**
 * Real Cluster - represents m roots at real value x
 * Denoted as RC(x, m)
 */
class RealCluster {
    constructor(id, x, multiplicity) {
        this.id = id;
        this.type = 'real';
        this.x = x;                      // Position on real axis
        this.multiplicity = multiplicity; // m ≥ 1

        // Validate
        if (multiplicity < 1) {
            throw new Error('Real cluster multiplicity must be >= 1');
        }
    }

    getDegreeContribution() {
        return this.multiplicity;
    }

    clone(overrides = {}) {
        return new RealCluster(
            overrides.id || this.id,
            overrides.x !== undefined ? overrides.x : this.x,
            overrides.multiplicity || this.multiplicity
        );
    }

    toString() {
        return `RC(${this.x.toFixed(3)}, ${this.multiplicity})`;
    }
}

/**
 * Conjugate Pair Cluster - represents k pairs at a±bi
 * Denoted as CPC(a, b, k) representing 2k total roots
 */
class ConjugatePairCluster {
    constructor(id, real, imag, pairs) {
        this.id = id;
        this.type = 'conjugate';
        this.real = real;                // Real part a
        this.imag = Math.abs(imag);      // Imaginary part b (ALWAYS stored as positive)
        this.pairs = pairs;              // Number of pairs k ≥ 1

        // Validate
        if (pairs < 1) {
            throw new Error('Conjugate pair cluster must have >= 1 pair');
        }
        if (this.imag <= 0) {
            throw new Error('Conjugate pair cluster must have positive imaginary part');
        }
    }

    getDegreeContribution() {
        return 2 * this.pairs;
    }

    getUpperHalf() {
        return { x: this.real, y: this.imag };
    }

    getLowerHalf() {
        return { x: this.real, y: -this.imag };
    }

    clone(overrides = {}) {
        return new ConjugatePairCluster(
            overrides.id || this.id,
            overrides.real !== undefined ? overrides.real : this.real,
            overrides.imag !== undefined ? overrides.imag : this.imag,
            overrides.pairs || this.pairs
        );
    }

    toString() {
        return `CPC(${this.real.toFixed(3)}, ${this.imag.toFixed(3)}, ${this.pairs})`;
    }
}

/**
 * Cluster Registry - manages all clusters and enforces invariants
 */
class ClusterRegistry {
    constructor() {
        this.clusters = new Map();
        this.nextId = 1;
    }

    addCluster(cluster) {
        if (!cluster.id) {
            cluster.id = `cluster_${this.nextId++}`;
        }
        this.clusters.set(cluster.id, cluster);
        return cluster;
    }

    removeCluster(clusterId) {
        return this.clusters.delete(clusterId);
    }

    getCluster(clusterId) {
        return this.clusters.get(clusterId);
    }

    clear() {
        this.clusters.clear();
        this.nextId = 1;
    }

    getTotalDegree() {
        let degree = 0;
        for (const cluster of this.clusters.values()) {
            degree += cluster.getDegreeContribution();
        }
        return degree;
    }

    validateInvariants() {
        const errors = [];
        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'real') {
                if (cluster.multiplicity < 1) {
                    errors.push(`RC ${cluster.id} has invalid multiplicity: ${cluster.multiplicity}`);
                }
            } else if (cluster.type === 'conjugate') {
                if (cluster.pairs < 1) {
                    errors.push(`CPC ${cluster.id} has invalid pairs: ${cluster.pairs}`);
                }
                if (cluster.imag <= 0) {
                    errors.push(`CPC ${cluster.id} has non-positive imaginary: ${cluster.imag}`);
                }
            }
        }
        return errors;
    }
}

/**
 * Constants from Section 3.1 and 5.1 - SINGLE SOURCE OF TRUTH
 */
const Tolerances = {
    pixels: {
        selection: 15,       // Click detection radius
        merge: 10,          // Merge trigger distance
        pairLiftMin: 20,    // Minimum pixels for pair lift
        peelMin: 10,        // Minimum pixels for peel
        minMove: 1          // Minimum movement to register
    },
    machine: {
        absolute: Number.EPSILON,
        relative: 1e-14
    }
};

const AxisSnap = {
    enter: 2,   // Pixels to snap to real axis
    exit: 5     // Pixels to leave real axis (hysteresis)
};

// [ClusterOperations class from phase1-2.js would go here - omitted for brevity]
// The full ClusterOperations implementation is in phase1-2.js

// ============================================================================
// PHASE 3: Gesture Controller Implementation (NEW)
// ============================================================================

/**
 * Drag modes from Section 4.3
 */
const DragMode = {
    NONE: 'none',
    REGULAR: 'regular',
    PEEL: 'peel',
    PAIR_LIFT: 'pair_lift'
};

/**
 * Drag state tracking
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
        this.mergeTargetId = null;  // FIX: Track ID for comparison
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
 */
class GestureController {
    constructor(registry, operations, visualizer = null) {
        // Validate inputs
        if (!registry) throw new Error('Registry required');
        if (!operations) throw new Error('Operations required');

        this.registry = registry;
        this.operations = operations;
        this.visualizer = visualizer;

        // Drag state
        this.dragState = new DragState();

        // Undo stack
        this.undoStack = [];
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

        // Pixel scale (zoom level)
        this.pixelScale = 50;

        // Viewport bounds (for Section 9.2)
        this.viewportBounds = null;
    }

    /**
     * Set viewport bounds for edge constraints
     */
    setViewportBounds(minX, minY, maxX, maxY) {
        this.viewportBounds = { minX, minY, maxX, maxY };
    }

    /**
     * Set callback functions
     */
    setCallback(name, fn) {
        if (name in this.callbacks) {
            this.callbacks[name] = fn;
        }
    }

    /**
     * Set pixel scale for coordinate conversion
     */
    setPixelScale(scale) {
        if (scale <= 0) throw new Error('Pixel scale must be positive');
        this.pixelScale = scale;
        this.operations.setPixelScale(scale);
    }

    /**
     * Convert screen to world coordinates
     * Y is inverted: screen Y increases downward, world Y increases upward
     */
    screenToWorld(screenX, screenY) {
        return {
            x: screenX / this.pixelScale,
            y: -screenY / this.pixelScale
        };
    }

    /**
     * Convert world to screen coordinates
     */
    worldToScreen(worldX, worldY) {
        return {
            x: worldX * this.pixelScale,
            y: -worldY * this.pixelScale
        };
    }

    /**
     * Section 8.1 - Drag Initiation
     */
    handleMouseDown(screenX, screenY, shiftKey = false, ctrlKey = false) {
        // Validate inputs
        if (typeof screenX !== 'number' || typeof screenY !== 'number') {
            return false;
        }

        // Step 1: Pre-drag canonicalization
        const merges = this.operations.canonicalizeBeforeDrag(this.pixelScale);
        if (merges.length > 0) {
            console.log('Pre-drag canonicalization:', merges);
        }

        // Step 2: Convert to world coordinates
        const worldPos = this.screenToWorld(screenX, screenY);

        // Step 3: Find clusters within selection threshold
        const candidates = this.findClustersAtPoint(worldPos, Tolerances.pixels.selection);

        if (candidates.length === 0) {
            return false;  // No cluster found
        }

        // Step 4: Selection priority
        const selected = this.selectBestCandidate(candidates, worldPos);
        if (!selected) return false;

        // Step 5: Initialize drag state
        this.dragState.reset();
        this.dragState.isDragging = true;
        this.dragState.cluster = selected.cluster;
        this.dragState.originalCluster = this.cloneCluster(selected.cluster);

        // Store positions
        this.dragState.startScreenPos = { x: screenX, y: screenY };
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.startWorldPos = worldPos;
        this.dragState.currentWorldPos = worldPos;

        // For CPC: determine control half
        if (selected.cluster.type === 'conjugate') {
            this.dragState.controlHalf = selected.clickedHalf;
        }

        // Store modifier keys
        this.dragState.operationData.shiftKey = shiftKey;
        this.dragState.operationData.ctrlKey = ctrlKey;

        // Determine initial mode
        if (!shiftKey) {
            this.dragState.mode = DragMode.REGULAR;
            this.dragState.modeLocked = true;
        }

        // Trigger callback
        if (this.callbacks.onDragStart) {
            this.callbacks.onDragStart(this.dragState);
        }

        return true;
    }

    /**
     * Section 8.2 - Drag Update
     */
    handleMouseMove(screenX, screenY) {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;  // FIX: Null check

        // Update positions
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.currentWorldPos = this.screenToWorld(screenX, screenY);

        // Calculate deltas
        this.dragState.deltaScreen = {
            x: screenX - this.dragState.startScreenPos.x,
            y: screenY - this.dragState.startScreenPos.y
        };

        this.dragState.deltaWorld = {
            x: this.dragState.currentWorldPos.x - this.dragState.startWorldPos.x,
            y: this.dragState.currentWorldPos.y - this.dragState.startWorldPos.y
        };

        // Apply viewport constraints (Section 9.2)
        this.applyViewportConstraints();

        // Gesture disambiguation
        if (!this.dragState.modeLocked && this.dragState.operationData.shiftKey) {
            this.updateDragMode();
        }

        // Apply drag constraints
        this.applyDragConstraints();

        // Update preview
        this.updatePreview();

        // Check proximity
        this.checkProximity();

        // Trigger callback
        if (this.callbacks.onDragUpdate) {
            this.callbacks.onDragUpdate(this.dragState);
        }
    }

    /**
     * Apply viewport edge constraints (Section 9.2)
     */
    applyViewportConstraints() {
        if (!this.viewportBounds) return;

        const bounds = this.viewportBounds;
        const currentWorld = this.dragState.currentWorldPos;
        const softMargin = 10 / this.pixelScale;  // 10 pixels in world space
        const hardMargin = 5 / this.pixelScale;   // 5 pixels in world space

        // Soft constraint: elastic pull-back
        if (currentWorld.x < bounds.minX + softMargin) {
            const overshoot = bounds.minX + softMargin - currentWorld.x;
            this.dragState.deltaWorld.x += overshoot * 0.3;  // 30% pullback
        }
        if (currentWorld.x > bounds.maxX - softMargin) {
            const overshoot = currentWorld.x - (bounds.maxX - softMargin);
            this.dragState.deltaWorld.x -= overshoot * 0.3;
        }

        // Hard constraint: cannot exceed
        const hardMinX = bounds.minX - hardMargin;
        const hardMaxX = bounds.maxX + hardMargin;
        if (currentWorld.x < hardMinX) {
            this.dragState.currentWorldPos.x = hardMinX;
            this.dragState.deltaWorld.x = hardMinX - this.dragState.startWorldPos.x;
        }
        if (currentWorld.x > hardMaxX) {
            this.dragState.currentWorldPos.x = hardMaxX;
            this.dragState.deltaWorld.x = hardMaxX - this.dragState.startWorldPos.x;
        }
    }

    /**
     * Section 8.3 - Drag Release (CRITICAL ORDER)
     */
    handleMouseUp() {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;  // FIX: Null check

        // Check for operation commitment
        const shouldCommit = this.checkCommitment();

        if (shouldCommit) {
            // Begin atomic operation
            this.beginUndoOperation();

            try {
                // Step 3a: Axis Snap Check
                if (this.dragState.wouldSnapToAxis &&
                    this.dragState.cluster.type === 'conjugate') {
                    this.performAxisSnap();
                }

                // Step 3b: Type Conversion
                if (this.dragState.mode === DragMode.PAIR_LIFT) {
                    this.performPairLift();
                }

                // Step 3c: Complete peel
                if (this.dragState.mode === DragMode.PEEL) {
                    this.completePeel();
                }

                // Step 3d: Regular movement
                if (this.dragState.mode === DragMode.REGULAR) {
                    this.completeRegularMove();
                }

                // Step 3e: Merge Detection
                this.performMerges();

                // Step 3f: Final canonicalization
                this.operations.canonicalizeBeforeDrag(this.pixelScale);

                // Commit undo
                this.commitUndoOperation();

            } catch (error) {
                // Rollback on error
                this.rollbackUndoOperation();
                if (this.callbacks.onError) {
                    this.callbacks.onError(error.message);
                }
            }
        } else {
            // Operation cancelled
            this.revertPreview();
        }

        // Clear snap states
        if (this.operations.clearAllSnapStates) {
            this.operations.clearAllSnapStates();
        }

        // Trigger callback
        if (this.callbacks.onDragEnd) {
            this.callbacks.onDragEnd(this.dragState, shouldCommit);
        }

        // Reset drag state
        this.dragState.reset();
    }

    /**
     * Section 4.3 - Gesture Disambiguation
     */
    updateDragMode() {
        if (this.dragState.modeLocked) return;
        if (!this.dragState.cluster) return;  // FIX: Null check

        const cluster = this.dragState.cluster;
        const absX = Math.abs(this.dragState.deltaScreen.x);
        const absY = Math.abs(this.dragState.deltaScreen.y);

        // For CPC with Shift: always peel
        if (cluster.type === 'conjugate' && cluster.pairs >= 2) {
            const totalDisplacement = Math.sqrt(absX ** 2 + absY ** 2);
            if (totalDisplacement >= Tolerances.pixels.peelMin) {
                this.dragState.mode = DragMode.PEEL;
                this.dragState.modeLocked = true;
                if (this.callbacks.onModeChange) {
                    this.callbacks.onModeChange(DragMode.PEEL);
                }
            }
            return;
        }

        // For RC: ratio-based disambiguation
        if (cluster.type === 'real' && cluster.multiplicity >= 2) {
            const liftPossible = cluster.multiplicity >= 2;
            const liftCrossed = liftPossible && absY >= Tolerances.pixels.pairLiftMin;
            const peelCrossed = absX >= Tolerances.pixels.peelMin;

            if (!liftCrossed && !peelCrossed) {
                return;
            }

            let newMode = DragMode.NONE;

            if (liftCrossed && peelCrossed) {
                const liftRatio = absY / Tolerances.pixels.pairLiftMin;
                const peelRatio = absX / Tolerances.pixels.peelMin;

                if (liftRatio > peelRatio) {
                    newMode = DragMode.PAIR_LIFT;
                } else {
                    // CRITICAL: Equal ratios → PEEL wins
                    newMode = DragMode.PEEL;
                }
            } else if (liftCrossed) {
                newMode = DragMode.PAIR_LIFT;
            } else if (peelCrossed) {
                newMode = DragMode.PEEL;
            }

            if (newMode !== DragMode.NONE) {
                this.dragState.mode = newMode;
                this.dragState.modeLocked = true;
                if (this.callbacks.onModeChange) {
                    this.callbacks.onModeChange(newMode);
                }
            }
        }
    }

    /**
     * Apply movement constraints
     */
    applyDragConstraints() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        if (mode === DragMode.REGULAR || mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                // Real clusters: horizontal only
                this.dragState.deltaWorld.y = 0;
                this.dragState.currentWorldPos.y = this.dragState.startWorldPos.y;
            }
        }
    }

    /**
     * Update preview
     */
    updatePreview() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        this.dragState.previewCluster = null;

        if (mode === DragMode.REGULAR) {
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new RealCluster(
                    'preview_' + Date.now(),  // FIX: Unique ID
                    this.dragState.startWorldPos.x + this.dragState.deltaWorld.x,
                    cluster.multiplicity
                );
            } else {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    'preview_' + Date.now(),
                    this.dragState.startWorldPos.x + this.dragState.deltaWorld.x,
                    Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y),
                    cluster.pairs
                );
            }
        }

        if (mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new RealCluster(
                    'preview_' + Date.now(),
                    this.dragState.currentWorldPos.x,
                    1
                );
            } else {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    'preview_' + Date.now(),
                    this.dragState.currentWorldPos.x,
                    Math.abs(this.dragState.currentWorldPos.y),
                    1
                );
            }
        }

        if (mode === DragMode.PAIR_LIFT) {
            const absImag = Math.abs(this.dragState.deltaWorld.y);
            const minImag = Tolerances.pixels.pairLiftMin / this.pixelScale;
            if (absImag >= minImag) {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    'preview_' + Date.now(),
                    cluster.x,
                    absImag,
                    1
                );
                this.dragState.operationData.liftControlHalf =
                    this.dragState.deltaWorld.y > 0 ? 'upper' : 'lower';
            }
        }

        if (this.callbacks.onPreviewUpdate) {
            this.callbacks.onPreviewUpdate(this.dragState.previewCluster);
        }
    }

    /**
     * Check proximity to axis and other clusters
     */
    checkProximity() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;

        // Check axis proximity for CPC
        if (cluster.type === 'conjugate' && this.dragState.mode === DragMode.REGULAR) {
            const currentImag = Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y);
            const pixelDistance = currentImag * this.pixelScale;

            const wasSnapped = this.dragState.wouldSnapToAxis;

            if (!wasSnapped && pixelDistance < AxisSnap.enter) {
                this.dragState.wouldSnapToAxis = true;
                if (this.callbacks.onAxisSnapChange) {
                    this.callbacks.onAxisSnapChange(true);
                }
            } else if (wasSnapped && pixelDistance > AxisSnap.exit) {
                this.dragState.wouldSnapToAxis = false;
                if (this.callbacks.onAxisSnapChange) {
                    this.callbacks.onAxisSnapChange(false);
                }
            }
        }

        // Check merge targets
        if ((this.dragState.mode === DragMode.REGULAR ||
             this.dragState.mode === DragMode.PEEL) &&
            this.dragState.previewCluster) {

            const preview = this.dragState.previewCluster;
            const targets = Array.from(this.registry.clusters.values())
                .filter(c => c.id !== cluster.id);

            const mergeCandidate = this.operations.resolveCollisions ?
                this.operations.resolveCollisions(preview, targets, this.pixelScale) :
                null;

            // FIX: Compare by ID, not object reference
            const newMergeId = mergeCandidate ? mergeCandidate.cluster.id : null;
            if (newMergeId !== this.dragState.mergeTargetId) {
                this.dragState.mergeTarget = mergeCandidate;
                this.dragState.mergeTargetId = newMergeId;
                if (this.callbacks.onMergeTargetChange) {
                    this.callbacks.onMergeTargetChange(mergeCandidate);
                }
            }
        }
    }

    /**
     * Check if operation should be committed
     */
    checkCommitment() {
        const mode = this.dragState.mode;
        const totalDisplacement = this.dragState.getTotalPixelDisplacement();

        if (mode === DragMode.PEEL) {
            return totalDisplacement >= Tolerances.pixels.peelMin;
        }

        if (mode === DragMode.PAIR_LIFT) {
            const absY = Math.abs(this.dragState.deltaScreen.y);
            return absY >= Tolerances.pixels.pairLiftMin;
        }

        if (mode === DragMode.REGULAR) {
            return true;
        }

        return false;
    }

    /**
     * Perform axis snap
     */
    performAxisSnap() {
        if (!this.dragState.cluster) return;
        if (!this.operations.landPair) return;

        const cluster = this.dragState.cluster;
        if (cluster.type !== 'conjugate') return;

        const result = this.operations.landPair(cluster, this.pixelScale);
        if (result && result.mergedWithExisting) {
            this.dragState.cluster = result.resultCluster;
        }
    }

    /**
     * Perform pair lift
     */
    performPairLift() {
        if (!this.dragState.cluster) return;
        if (!this.operations.liftPair) return;

        const cluster = this.dragState.cluster;
        if (cluster.type !== 'real' || cluster.multiplicity < 2) return;

        const deltaY = this.dragState.deltaWorld.y;
        const result = this.operations.liftPair(cluster, deltaY);
        if (result) {
            this.dragState.cluster = result.newCPC;
            this.dragState.operationData.liftResult = result;
        }
    }

    /**
     * Complete peel operation
     */
    completePeel() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const targetPos = this.dragState.currentWorldPos;

        if (cluster.type === 'real' && this.operations.peelReal) {
            const result = this.operations.peelReal(cluster, targetPos.x);
            if (result) {
                this.dragState.cluster = result.peeledCluster;
            }
        } else if (cluster.type === 'conjugate' && this.operations.peelConjugatePair) {
            const result = this.operations.peelConjugatePair(
                cluster,
                targetPos.x,
                targetPos.y
            );
            if (result) {
                this.dragState.cluster = result.peeledCluster;
            }
        }
    }

    /**
     * Complete regular movement
     */
    completeRegularMove() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;

        if (cluster.type === 'real') {
            cluster.x = this.dragState.startWorldPos.x + this.dragState.deltaWorld.x;
        } else {
            cluster.real = this.dragState.startWorldPos.x + this.dragState.deltaWorld.x;
            cluster.imag = Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y);
        }
    }

    /**
     * Perform merges
     */
    performMerges() {
        if (!this.dragState.mergeTarget) return;
        if (!this.dragState.cluster) return;

        const moving = this.dragState.cluster;
        const target = this.dragState.mergeTarget.cluster;

        if (!target) return;

        if (moving.type === 'real' && target.type === 'real' &&
            this.operations.mergeRealClusters) {
            const result = this.operations.mergeRealClusters(moving, target);
            if (result) {
                this.dragState.cluster = result;
            }
        } else if (moving.type === 'conjugate' && target.type === 'conjugate' &&
                   this.operations.mergeConjugatePairs) {
            const result = this.operations.mergeConjugatePairs(moving, target);
            if (result) {
                this.dragState.cluster = result;
            }
        }
    }

    /**
     * Find clusters at point
     */
    findClustersAtPoint(worldPos, pixelTolerance) {
        const candidates = [];
        const worldTolerance = pixelTolerance / this.pixelScale;

        for (const cluster of this.registry.clusters.values()) {
            if (cluster.type === 'real') {
                const dist = Math.abs(cluster.x - worldPos.x);
                if (Math.abs(worldPos.y) < worldTolerance && dist < worldTolerance) {
                    candidates.push({
                        cluster: cluster,
                        distance: dist * this.pixelScale,
                        clickedHalf: null
                    });
                }
            } else {
                const upperDist = Math.sqrt(
                    (cluster.real - worldPos.x) ** 2 +
                    (cluster.imag - worldPos.y) ** 2
                );
                const lowerDist = Math.sqrt(
                    (cluster.real - worldPos.x) ** 2 +
                    (-cluster.imag - worldPos.y) ** 2
                );

                if (upperDist < worldTolerance) {
                    candidates.push({
                        cluster: cluster,
                        distance: upperDist * this.pixelScale,
                        clickedHalf: 'upper'
                    });
                }
                if (lowerDist < worldTolerance) {
                    candidates.push({
                        cluster: cluster,
                        distance: lowerDist * this.pixelScale,
                        clickedHalf: 'lower'
                    });
                }
            }
        }

        return candidates;
    }

    /**
     * Select best candidate
     */
    selectBestCandidate(candidates, worldPos) {
        if (candidates.length === 0) return null;

        candidates.sort((a, b) => {
            if (Math.abs(a.distance - b.distance) > 0.1) {
                return a.distance - b.distance;
            }

            const multA = a.cluster.type === 'real' ?
                a.cluster.multiplicity : 2 * a.cluster.pairs;
            const multB = b.cluster.type === 'real' ?
                b.cluster.multiplicity : 2 * b.cluster.pairs;

            if (multA !== multB) {
                return multB - multA;
            }

            return a.cluster.id.localeCompare(b.cluster.id);
        });

        return candidates[0];
    }

    /**
     * Revert preview
     */
    revertPreview() {
        if (!this.dragState.originalCluster || !this.dragState.cluster) return;

        const original = this.dragState.originalCluster;
        const current = this.dragState.cluster;

        if (current.type === 'real') {
            current.x = original.x;
            current.multiplicity = original.multiplicity;
        } else {
            current.real = original.real;
            current.imag = original.imag;
            current.pairs = original.pairs;
        }
    }

    /**
     * Clone cluster
     */
    cloneCluster(cluster) {
        if (!cluster) return null;

        if (cluster.type === 'real') {
            return new RealCluster(cluster.id, cluster.x, cluster.multiplicity);
        } else {
            return new ConjugatePairCluster(
                cluster.id,
                cluster.real,
                cluster.imag,
                cluster.pairs
            );
        }
    }

    /**
     * Begin undo operation
     */
    beginUndoOperation() {
        this.currentUndoFrame = {
            timestamp: Date.now(),
            clusters: new Map(),
            operations: []
        };

        for (const [id, cluster] of this.registry.clusters) {
            this.currentUndoFrame.clusters.set(id, this.cloneCluster(cluster));
        }
    }

    /**
     * Commit undo operation
     */
    commitUndoOperation() {
        if (this.currentUndoFrame) {
            this.undoStack.push(this.currentUndoFrame);
            if (this.undoStack.length > this.maxUndoSize) {
                this.undoStack.shift();
            }
            this.currentUndoFrame = null;
        }
    }

    /**
     * Rollback undo operation
     */
    rollbackUndoOperation() {
        if (!this.currentUndoFrame) return;

        this.registry.clear();
        for (const [id, cluster] of this.currentUndoFrame.clusters) {
            this.registry.clusters.set(id, this.cloneCluster(cluster));
        }

        this.currentUndoFrame = null;
    }

    /**
     * Perform undo
     */
    undo() {
        if (this.undoStack.length === 0) return false;

        const frame = this.undoStack.pop();
        this.registry.clear();
        for (const [id, cluster] of frame.clusters) {
            this.registry.clusters.set(id, this.cloneCluster(cluster));
        }

        return true;
    }

    /**
     * Clear undo history
     */
    clearUndoHistory() {
        this.undoStack = [];
    }

    /**
     * Clean up callbacks and resources
     */
    destroy() {
        this.dragState.reset();
        this.undoStack = [];
        this.currentUndoFrame = null;
        for (const key in this.callbacks) {
            this.callbacks[key] = null;
        }
    }
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        // Phase 1-2 exports
        RealCluster,
        ConjugatePairCluster,
        ClusterRegistry,
        // ClusterOperations would be here
        Tolerances,
        AxisSnap,
        
        // Phase 3 exports
        GestureController,
        DragMode,
        DragState
    };
}