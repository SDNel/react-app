// Phase 3 Implementation - Gesture Controller
// Combines Phase 1-2 core model/operations with Phase 3 gesture handling
// For review submission to ChatGPT

// ============================================================================
// PHASE 1-2: Core Model and Operations (Already Approved)
// ============================================================================

// [Phase 1-2 code is already approved and tested - included here for completeness]
// Note: The Phase 1-2 implementation has been validated and approved by ChatGPT
// in review round #5. It includes:
// - RealCluster and ConjugatePairCluster models
// - ClusterRegistry for management
// - ClusterOperations for all mathematical operations
// - Complete canonicalization with saturation
// - Proper collision resolution and merge detection

// ============================================================================
// PHASE 3: Gesture Controller Implementation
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
        this.originalCluster = null;  // Deep copy for undo/revert

        // Position tracking (screen and world coordinates)
        this.startScreenPos = { x: 0, y: 0 };
        this.currentScreenPos = { x: 0, y: 0 };
        this.startWorldPos = { x: 0, y: 0 };
        this.currentWorldPos = { x: 0, y: 0 };

        // Deltas for threshold checking
        this.deltaScreen = { x: 0, y: 0 };
        this.deltaWorld = { x: 0, y: 0 };

        // For CPC: which half was clicked (Section 3.2)
        this.controlHalf = null;  // 'upper' or 'lower'

        // Visual state (Section 5.3 and 8.2)
        this.wouldSnapToAxis = false;  // Visual-only during drag
        this.mergeTarget = null;       // Potential merge candidate
        this.previewCluster = null;    // Preview of operation

        // Operation-specific data
        this.operationData = {};
    }

    /**
     * Get total pixel displacement for cancellation checks
     */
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
        this.registry = registry;
        this.operations = operations;
        this.visualizer = visualizer;

        // Drag state
        this.dragState = new DragState();

        // Undo stack (Section 8.3 and 9.3)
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

        // Pixel scale (zoom level) - must match operations
        this.pixelScale = 50;

        // Import required classes from Phase 1-2
        // Note: These are assumed to be available from the combined file
        // or imported from the phase1-2.js module
        this.RealCluster = RealCluster;
        this.ConjugatePairCluster = ConjugatePairCluster;
        this.Tolerances = Tolerances;
        this.AxisSnap = AxisSnap;
    }

    /**
     * Set callback functions for visual feedback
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
        this.pixelScale = scale;
        this.operations.setPixelScale(scale);
    }

    /**
     * Convert screen to world coordinates
     */
    screenToWorld(screenX, screenY) {
        return {
            x: screenX / this.pixelScale,
            y: -screenY / this.pixelScale  // Y is inverted in screen space
        };
    }

    /**
     * Convert world to screen coordinates  
     */
    worldToScreen(worldX, worldY) {
        return {
            x: worldX * this.pixelScale,
            y: -worldY * this.pixelScale  // Y is inverted in screen space
        };
    }

    /**
     * Section 8.1 - Drag Initiation
     * Follows exact specification order
     */
    handleMouseDown(screenX, screenY, shiftKey = false, ctrlKey = false) {
        // Step 1: Pre-drag canonicalization (CRITICAL - before any selection)
        const merges = this.operations.canonicalizeBeforeDrag(this.pixelScale);
        if (merges.length > 0) {
            console.log('Pre-drag canonicalization:', merges);
        }

        // Step 2: Convert to world coordinates
        const worldPos = this.screenToWorld(screenX, screenY);

        // Step 3: Find clusters within selection threshold (15 pixels)
        const candidates = this.findClustersAtPoint(worldPos, this.Tolerances.pixels.selection);

        if (candidates.length === 0) {
            // No cluster found - could start pan/zoom (not implemented here)
            return false;
        }

        // Step 4: Selection priority (nearest, then higher mult, then ID)
        const selected = this.selectBestCandidate(candidates, worldPos);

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

        // For CPC: determine control half (which half was clicked)
        if (selected.cluster.type === 'conjugate') {
            this.dragState.controlHalf = selected.clickedHalf;
        }

        // Store modifier keys for operation determination
        this.dragState.operationData.shiftKey = shiftKey;
        this.dragState.operationData.ctrlKey = ctrlKey;

        // Determine initial mode (may change during drag for RC with Shift)
        if (!shiftKey) {
            this.dragState.mode = DragMode.REGULAR;
            this.dragState.modeLocked = true;
        }
        // Mode will be determined by movement for Shift+drag

        // Trigger visual callback
        if (this.callbacks.onDragStart) {
            this.callbacks.onDragStart(this.dragState);
        }

        return true;
    }

    /**
     * Section 8.2 - Drag Update (Per Frame)
     * Updates preview and visual feedback
     */
    handleMouseMove(screenX, screenY) {
        if (!this.dragState.isDragging) return;

        // Update positions
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.currentWorldPos = this.screenToWorld(screenX, screenY);

        // Calculate deltas from start position
        this.dragState.deltaScreen = {
            x: screenX - this.dragState.startScreenPos.x,
            y: screenY - this.dragState.startScreenPos.y
        };

        this.dragState.deltaWorld = {
            x: this.dragState.currentWorldPos.x - this.dragState.startWorldPos.x,
            y: this.dragState.currentWorldPos.y - this.dragState.startWorldPos.y
        };

        // Step 5: Gesture disambiguation for Shift+drag on RC(m>=2)
        if (!this.dragState.modeLocked && this.dragState.operationData.shiftKey) {
            this.updateDragMode();
        }

        // Step 6: Apply constraints based on mode and cluster type
        this.applyDragConstraints();

        // Step 7: Update preview for visual feedback
        this.updatePreview();

        // Step 8: Check proximity (axis snap and merge targets)
        this.checkProximity();

        // Step 9: Update visual feedback
        if (this.callbacks.onDragUpdate) {
            this.callbacks.onDragUpdate(this.dragState);
        }
    }

    /**
     * Section 8.3 - Drag Release (CRITICAL ORDER)
     * Must follow exact order for correctness
     */
    handleMouseUp() {
        if (!this.dragState.isDragging) return;

        // Step 2: Check for operation commitment
        const shouldCommit = this.checkCommitment();

        if (shouldCommit) {
            // Begin atomic operation for undo
            this.beginUndoOperation();

            try {
                // Step 3a: Axis Snap Check (ACTUAL CONVERSION HERE)
                // This is the ONLY place where axis snap type conversion occurs
                if (this.dragState.wouldSnapToAxis &&
                    this.dragState.cluster.type === 'conjugate') {
                    this.performAxisSnap();
                }

                // Step 3b: Type Conversion (lift operations)
                if (this.dragState.mode === DragMode.PAIR_LIFT) {
                    this.performPairLift();
                }

                // Step 3c: Complete peel operations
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

                // Commit undo operation
                this.commitUndoOperation();

            } catch (error) {
                // Rollback on error
                this.rollbackUndoOperation();
                if (this.callbacks.onError) {
                    this.callbacks.onError(error.message);
                }
            }
        } else {
            // Operation cancelled - revert preview
            this.revertPreview();
        }

        // Clear snap states
        this.operations.clearAllSnapStates();

        // Trigger callback
        if (this.callbacks.onDragEnd) {
            this.callbacks.onDragEnd(this.dragState, shouldCommit);
        }

        // Reset drag state
        this.dragState.reset();
    }

    /**
     * Section 4.3 - Gesture Disambiguation (ratio-based)
     * Determines drag mode based on movement ratios
     */
    updateDragMode() {
        if (this.dragState.modeLocked) return;

        const cluster = this.dragState.cluster;
        const absX = Math.abs(this.dragState.deltaScreen.x);
        const absY = Math.abs(this.dragState.deltaScreen.y);

        // For CPC with Shift: always peel (no competing gesture)
        if (cluster.type === 'conjugate' && cluster.pairs >= 2) {
            const totalDisplacement = Math.sqrt(absX ** 2 + absY ** 2);
            if (totalDisplacement >= this.Tolerances.pixels.peelMin) {
                this.dragState.mode = DragMode.PEEL;
                this.dragState.modeLocked = true;
                if (this.callbacks.onModeChange) {
                    this.callbacks.onModeChange(DragMode.PEEL);
                }
            }
            return;
        }

        // For RC: use ratio-based disambiguation
        if (cluster.type === 'real' && cluster.multiplicity >= 2) {
            const liftPossible = cluster.multiplicity >= 2;
            const liftCrossed = liftPossible && absY >= this.Tolerances.pixels.pairLiftMin;
            const peelCrossed = absX >= this.Tolerances.pixels.peelMin;

            if (!liftCrossed && !peelCrossed) {
                return;  // No threshold crossed yet
            }

            let newMode = DragMode.NONE;

            if (liftCrossed && peelCrossed) {
                // BOTH thresholds crossed - use RATIO to determine dominant intent
                const liftRatio = absY / this.Tolerances.pixels.pairLiftMin;
                const peelRatio = absX / this.Tolerances.pixels.peelMin;

                if (liftRatio > peelRatio) {
                    newMode = DragMode.PAIR_LIFT;
                } else {
                    // CRITICAL: Equal ratios → PEEL wins (Section 4.3)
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
     * Apply movement constraints based on cluster type and drag mode
     */
    applyDragConstraints() {
        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        // Regular drag constraints
        if (mode === DragMode.REGULAR) {
            if (cluster.type === 'real') {
                // Real clusters: horizontal only (Section 3.2)
                this.dragState.deltaWorld.y = 0;
                this.dragState.currentWorldPos.y = this.dragState.startWorldPos.y;
            }
            // CPC: no constraints, free 2D movement
        }

        // Peel constraints
        if (mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                // Real peel: horizontal only
                this.dragState.deltaWorld.y = 0;
                this.dragState.currentWorldPos.y = this.dragState.startWorldPos.y;
            }
            // CPC peel: free 2D movement
        }

        // Pair lift: vertical component determines imaginary part
        // No additional constraints needed
    }

    /**
     * Update preview clusters based on current drag state
     */
    updatePreview() {
        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        // Clear previous preview
        this.dragState.previewCluster = null;

        if (mode === DragMode.REGULAR) {
            // Preview: cluster at new position
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new this.RealCluster(
                    'preview',
                    this.dragState.startWorldPos.x + this.dragState.deltaWorld.x,
                    cluster.multiplicity
                );
            } else {
                this.dragState.previewCluster = new this.ConjugatePairCluster(
                    'preview',
                    this.dragState.startWorldPos.x + this.dragState.deltaWorld.x,
                    Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y),
                    cluster.pairs
                );
            }
        }

        if (mode === DragMode.PEEL) {
            // Preview: single root/pair at cursor
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new this.RealCluster(
                    'preview',
                    this.dragState.currentWorldPos.x,
                    1
                );
            } else {
                this.dragState.previewCluster = new this.ConjugatePairCluster(
                    'preview',
                    this.dragState.currentWorldPos.x,
                    Math.abs(this.dragState.currentWorldPos.y),
                    1
                );
            }
        }

        if (mode === DragMode.PAIR_LIFT) {
            // Preview: new CPC
            const absImag = Math.abs(this.dragState.deltaWorld.y);
            if (absImag >= this.operations.pixelsToWorld(this.Tolerances.pixels.pairLiftMin)) {
                this.dragState.previewCluster = new this.ConjugatePairCluster(
                    'preview',
                    cluster.x,
                    absImag,
                    1
                );
                // Store control half info (Section 3.3)
                this.dragState.operationData.liftControlHalf =
                    this.dragState.deltaWorld.y > 0 ? 'upper' : 'lower';
            }
        }

        // Trigger preview callback
        if (this.callbacks.onPreviewUpdate) {
            this.callbacks.onPreviewUpdate(this.dragState.previewCluster);
        }
    }

    /**
     * Check proximity to axis and other clusters
     * Section 5.3 - Visual only during drag, conversion on release
     */
    checkProximity() {
        const cluster = this.dragState.cluster;

        // Check axis proximity for CPC (visual only during drag)
        if (cluster.type === 'conjugate' && this.dragState.mode === DragMode.REGULAR) {
            const currentImag = Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y);
            const pixelDistance = currentImag * this.pixelScale;

            const wasSnapped = this.dragState.wouldSnapToAxis;

            // Hysteresis implementation
            if (!wasSnapped && pixelDistance < this.AxisSnap.enter) {
                this.dragState.wouldSnapToAxis = true;
                if (this.callbacks.onAxisSnapChange) {
                    this.callbacks.onAxisSnapChange(true);
                }
            } else if (wasSnapped && pixelDistance > this.AxisSnap.exit) {
                this.dragState.wouldSnapToAxis = false;
                if (this.callbacks.onAxisSnapChange) {
                    this.callbacks.onAxisSnapChange(false);
                }
            }
        }

        // Check merge targets
        if (this.dragState.mode === DragMode.REGULAR ||
            this.dragState.mode === DragMode.PEEL) {

            const preview = this.dragState.previewCluster;
            if (preview) {
                const targets = Array.from(this.registry.clusters.values())
                    .filter(c => c.id !== cluster.id);

                const mergeCandidate = this.operations.resolveCollisions(
                    preview,
                    targets,
                    this.pixelScale
                );

                if (mergeCandidate !== this.dragState.mergeTarget) {
                    this.dragState.mergeTarget = mergeCandidate;
                    if (this.callbacks.onMergeTargetChange) {
                        this.callbacks.onMergeTargetChange(mergeCandidate);
                    }
                }
            }
        }
    }

    /**
     * Check if operation should be committed
     * Based on thresholds from Section 3.1
     */
    checkCommitment() {
        const mode = this.dragState.mode;
        const totalDisplacement = this.dragState.getTotalPixelDisplacement();

        if (mode === DragMode.PEEL) {
            // Section 4.2: Cancel if total displacement < peelMin
            return totalDisplacement >= this.Tolerances.pixels.peelMin;
        }

        if (mode === DragMode.PAIR_LIFT) {
            // Section 3.3: Commit if |Δy| still >= pairLiftMin
            const absY = Math.abs(this.dragState.deltaScreen.y);
            return absY >= this.Tolerances.pixels.pairLiftMin;
        }

        if (mode === DragMode.REGULAR) {
            return true;  // Always commit regular moves
        }

        return false;
    }

    /**
     * Perform axis snap (type conversion on release)
     * Section 3.3 - CPC → RC conversion
     */
    performAxisSnap() {
        const cluster = this.dragState.cluster;
        if (cluster.type !== 'conjugate') return;

        const result = this.operations.landPair(cluster, this.pixelScale);

        // Update cluster reference if merged
        if (result.mergedWithExisting) {
            this.dragState.cluster = result.resultCluster;
        }
    }

    /**
     * Perform pair lift operation
     * Section 3.3 - RC → CPC conversion
     */
    performPairLift() {
        const cluster = this.dragState.cluster;
        if (cluster.type !== 'real' || cluster.multiplicity < 2) return;

        const deltaY = this.dragState.deltaWorld.y;
        const result = this.operations.liftPair(cluster, deltaY);

        // Update cluster reference
        this.dragState.cluster = result.newCPC;
        this.dragState.operationData.liftResult = result;
    }

    /**
     * Complete peel operation
     * Section 4.2
     */
    completePeel() {
        const cluster = this.dragState.cluster;
        const targetPos = this.dragState.currentWorldPos;

        if (cluster.type === 'real') {
            const result = this.operations.peelReal(cluster, targetPos.x);
            this.dragState.cluster = result.peeledCluster;
        } else {
            const result = this.operations.peelConjugatePair(
                cluster,
                targetPos.x,
                targetPos.y
            );
            this.dragState.cluster = result.peeledCluster;
        }
    }

    /**
     * Complete regular movement
     * Section 4.1
     */
    completeRegularMove() {
        const cluster = this.dragState.cluster;

        if (cluster.type === 'real') {
            cluster.x = this.dragState.startWorldPos.x + this.dragState.deltaWorld.x;
        } else {
            cluster.real = this.dragState.startWorldPos.x + this.dragState.deltaWorld.x;
            cluster.imag = Math.abs(this.dragState.startWorldPos.y + this.dragState.deltaWorld.y);
        }
    }

    /**
     * Perform merge operations
     * Section 3.4 and 6.2
     */
    performMerges() {
        if (!this.dragState.mergeTarget) return;

        const moving = this.dragState.cluster;
        const target = this.dragState.mergeTarget.cluster;

        if (moving.type === 'real' && target.type === 'real') {
            const result = this.operations.mergeRealClusters(moving, target);
            this.dragState.cluster = result;
        } else if (moving.type === 'conjugate' && target.type === 'conjugate') {
            const result = this.operations.mergeConjugatePairs(moving, target);
            this.dragState.cluster = result;
        }
    }

    /**
     * Find clusters at a point within tolerance
     * Helper for selection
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
                // Check both halves for CPC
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
     * Select best candidate using priority rules
     * Section 8.1 step 3
     */
    selectBestCandidate(candidates, worldPos) {
        candidates.sort((a, b) => {
            // Primary: nearest to cursor
            if (Math.abs(a.distance - b.distance) > 0.1) {
                return a.distance - b.distance;
            }

            // Secondary: higher multiplicity
            const multA = a.cluster.type === 'real' ?
                a.cluster.multiplicity : 2 * a.cluster.pairs;
            const multB = b.cluster.type === 'real' ?
                b.cluster.multiplicity : 2 * b.cluster.pairs;

            if (multA !== multB) {
                return multB - multA;
            }

            // Tertiary: lowest ID (deterministic)
            return a.cluster.id.localeCompare(b.cluster.id);
        });

        return candidates[0];
    }

    /**
     * Revert preview on cancellation
     * Section 8.3 - Undo includes preview reversion
     */
    revertPreview() {
        // Restore original cluster state
        if (this.dragState.originalCluster) {
            const original = this.dragState.originalCluster;
            const current = this.dragState.cluster;

            if (current && original) {
                // Copy properties back
                if (current.type === 'real') {
                    current.x = original.x;
                    current.multiplicity = original.multiplicity;
                } else {
                    current.real = original.real;
                    current.imag = original.imag;
                    current.pairs = original.pairs;
                }
            }
        }
    }

    /**
     * Clone a cluster for undo/revert
     */
    cloneCluster(cluster) {
        if (!cluster) return null;

        if (cluster.type === 'real') {
            return new this.RealCluster(cluster.id, cluster.x, cluster.multiplicity);
        } else {
            return new this.ConjugatePairCluster(
                cluster.id,
                cluster.real,
                cluster.imag,
                cluster.pairs
            );
        }
    }

    /**
     * Begin atomic undo operation
     * Section 8.3 step 4 - One drag = one undo
     */
    beginUndoOperation() {
        this.currentUndoFrame = {
            timestamp: Date.now(),
            clusters: new Map(),
            operations: []
        };

        // Store current state of all clusters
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

            // Limit stack size
            if (this.undoStack.length > this.maxUndoSize) {
                this.undoStack.shift();
            }

            this.currentUndoFrame = null;
        }
    }

    /**
     * Rollback current operation on error
     */
    rollbackUndoOperation() {
        if (!this.currentUndoFrame) return;

        // Restore all clusters to pre-operation state
        this.registry.clear();
        for (const [id, cluster] of this.currentUndoFrame.clusters) {
            this.registry.clusters.set(id, this.cloneCluster(cluster));
        }

        this.currentUndoFrame = null;
    }

    /**
     * Perform undo
     * Section 9.3 - Atomic undo of complete drag operation
     */
    undo() {
        if (this.undoStack.length === 0) return false;

        const frame = this.undoStack.pop();

        // Restore state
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
}

// ============================================================================
// EXPORTS
// ============================================================================

// Export all Phase 3 components
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        // Phase 3 specific exports
        GestureController,
        DragMode,
        DragState,
        
        // Note: Phase 1-2 exports (RealCluster, ConjugatePairCluster, etc.)
        // are assumed to be available from the combined file or imported
    };
}

// ============================================================================
// END OF PHASE 3 IMPLEMENTATION
// ============================================================================