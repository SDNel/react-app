/**
 * Gesture Controller
 *
 * Manages user interactions for dragging polynomial roots
 * Simplified version adapted from phase1-4-integrated-proper.js
 * Works with PlotlyViewportAdapter and EnhancedClusterRegistry
 */

// Drag modes
const DragMode = {
    NONE: 'none',
    REGULAR: 'regular',
    PEEL: 'peel',
    PAIR_LIFT: 'pair_lift'
};

// Drag state management
class DragState {
    constructor() {
        this.reset();
    }

    reset() {
        this.isDragging = false;
        this.cluster = null;
        this.originalCluster = null;
        this.originalCenter = null;
        this.startScreenPos = null;
        this.currentScreenPos = null;
        this.startWorldPos = null;
        this.currentWorldPos = null;
        this.deltaScreen = { x: 0, y: 0 };
        this.deltaWorld = { x: 0, y: 0 };
        this.mode = DragMode.NONE;
        this.modeLocked = false;
        this.controlHalf = null; // For conjugate pairs: 'upper' or 'lower'
        this.previewCluster = null;
        this.mergeTarget = null;
        this.isSnapped = false;
        this.operationData = {
            shiftKey: false,
            ctrlKey: false
        };
    }
}

/**
 * Main GestureController class
 */
class GestureController {
    constructor(registry, operations, adapter = null) {
        if (!registry) throw new Error('Registry required');
        if (!operations) throw new Error('Operations required');

        this.registry = registry;
        this.operations = operations;
        this.adapter = adapter; // PlotlyViewportAdapter

        // Drag state
        this.dragState = new DragState();

        // Callbacks for visual feedback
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

        // Preview ID
        this.previewId = 'preview_cluster';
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
     * Handle mouse down - initiate drag
     */
    handleMouseDown(worldX, worldY, screenX, screenY, shiftKey = false, ctrlKey = false) {
        // Pre-drag canonicalization
        const merges = this.operations.canonicalizeBeforeDrag?.(this.operations.pixelScale);
        if (merges?.length > 0) {
            console.log('Pre-drag canonicalization:', merges);
        }

        // Find clusters at click point
        const worldPos = { x: worldX, y: worldY };
        const candidates = this.findClustersAtPoint(worldPos, 15); // 15 pixel tolerance

        if (candidates.length === 0) {
            return false;
        }

        // Select best candidate
        const selected = this.selectBestCandidate(candidates, worldPos);
        if (!selected) return false;

        // Initialize drag state
        this.dragState.reset();
        this.dragState.isDragging = true;
        this.dragState.cluster = selected.cluster;
        this.dragState.originalCluster = this.cloneCluster(selected.cluster);

        // Store original cluster center
        if (selected.cluster.type === 'real') {
            this.dragState.originalCenter = { x: selected.cluster.x, y: 0 };
        } else {
            this.dragState.originalCenter = {
                x: selected.cluster.real,
                y: selected.clickedHalf === 'upper' ? selected.cluster.imag : -selected.cluster.imag
            };
        }

        // Store positions
        this.dragState.startScreenPos = { x: screenX, y: screenY };
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.startWorldPos = worldPos;
        this.dragState.currentWorldPos = worldPos;

        // For conjugate pairs: determine control half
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
     * Handle mouse move - update drag
     */
    handleMouseMove(worldX, worldY, screenX, screenY) {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;

        // Update positions
        this.dragState.currentScreenPos = { x: screenX, y: screenY };
        this.dragState.currentWorldPos = { x: worldX, y: worldY };

        // Calculate deltas
        this.dragState.deltaScreen = {
            x: screenX - this.dragState.startScreenPos.x,
            y: screenY - this.dragState.startScreenPos.y
        };

        this.dragState.deltaWorld = {
            x: worldX - this.dragState.startWorldPos.x,
            y: worldY - this.dragState.startWorldPos.y
        };

        // Gesture disambiguation for Shift+drag
        if (!this.dragState.modeLocked && this.dragState.operationData.shiftKey) {
            this.updateDragMode();
        }

        // Apply drag constraints
        this.applyDragConstraints();

        // Update preview
        this.updatePreview();

        // Check proximity for merging
        this.checkProximity();

        // Trigger callback
        if (this.callbacks.onDragUpdate) {
            this.callbacks.onDragUpdate(this.dragState);
        }
    }

    /**
     * Handle mouse up - complete drag
     */
    handleMouseUp() {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;

        // Check if operation should be committed
        const shouldCommit = this.checkCommitment();

        if (shouldCommit) {
            try {
                // Axis snap for conjugate pairs near real axis
                if (this.dragState.cluster.type === 'conjugate' &&
                    this.dragState.mode === DragMode.REGULAR) {
                    const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
                    const pixelDistance = currentImag * this.operations.pixelScale;
                    if (pixelDistance < 2) { // 2 pixel snap threshold
                        this.performAxisSnap();
                    }
                }

                // Handle different drag modes
                if (this.dragState.mode === DragMode.PAIR_LIFT) {
                    this.performPairLift();
                } else if (this.dragState.mode === DragMode.PEEL) {
                    this.completePeel();
                } else if (this.dragState.mode === DragMode.REGULAR) {
                    this.completeRegularMove();
                }

                // Perform merges
                this.performMerges();

            } catch (error) {
                if (this.callbacks.onError) {
                    this.callbacks.onError(error.message);
                }
                console.error('Drag operation error:', error);
            }
        }

        // Trigger callback
        if (this.callbacks.onDragEnd) {
            this.callbacks.onDragEnd(this.dragState, shouldCommit);
        }

        // Reset drag state
        this.dragState.reset();
    }

    /**
     * Find clusters at a world point
     */
    findClustersAtPoint(worldPos, pixelTolerance) {
        const candidates = [];
        const tolerance = pixelTolerance / this.operations.pixelScale;

        for (const cluster of this.registry.clusters.values()) {
            if (cluster.type === 'real') {
                const dist = Math.abs(cluster.x - worldPos.x);
                if (dist <= tolerance && Math.abs(worldPos.y) <= tolerance) {
                    candidates.push({
                        cluster,
                        distance: dist,
                        clickedHalf: null
                    });
                }
            } else if (cluster.type === 'conjugate') {
                // Check upper half
                const upperDist = Math.sqrt(
                    (cluster.real - worldPos.x) ** 2 +
                    (cluster.imag - worldPos.y) ** 2
                );
                if (upperDist <= tolerance) {
                    candidates.push({
                        cluster,
                        distance: upperDist,
                        clickedHalf: 'upper'
                    });
                }

                // Check lower half
                const lowerDist = Math.sqrt(
                    (cluster.real - worldPos.x) ** 2 +
                    (-cluster.imag - worldPos.y) ** 2
                );
                if (lowerDist <= tolerance) {
                    candidates.push({
                        cluster,
                        distance: lowerDist,
                        clickedHalf: 'lower'
                    });
                }
            }
        }

        return candidates;
    }

    /**
     * Select best candidate from multiple options
     */
    selectBestCandidate(candidates, worldPos) {
        if (candidates.length === 0) return null;

        // Sort by distance
        candidates.sort((a, b) => a.distance - b.distance);

        // Prefer higher multiplicity/pairs
        const best = candidates[0];
        for (const candidate of candidates) {
            if (Math.abs(candidate.distance - best.distance) < 1e-10) {
                const bestCount = best.cluster.type === 'real' ?
                    best.cluster.multiplicity : best.cluster.pairs;
                const candidateCount = candidate.cluster.type === 'real' ?
                    candidate.cluster.multiplicity : candidate.cluster.pairs;

                if (candidateCount > bestCount) {
                    return candidate;
                }
            }
        }

        return best;
    }

    /**
     * Update drag mode based on gesture
     */
    updateDragMode() {
        if (this.dragState.modeLocked) return;
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const absX = Math.abs(this.dragState.deltaScreen.x);
        const absY = Math.abs(this.dragState.deltaScreen.y);

        // For conjugate pairs with Shift: peel mode
        if (cluster.type === 'conjugate' && cluster.pairs >= 2) {
            const totalDisplacement = Math.sqrt(absX ** 2 + absY ** 2);
            if (totalDisplacement >= 10) { // 10 pixel minimum
                this.dragState.mode = DragMode.PEEL;
                this.dragState.modeLocked = true;
                if (this.callbacks.onModeChange) {
                    this.callbacks.onModeChange(DragMode.PEEL);
                }
            }
            return;
        }

        // For real clusters: lift vs peel
        if (cluster.type === 'real' && cluster.multiplicity >= 2) {
            const liftPossible = cluster.multiplicity >= 2;
            const liftCrossed = liftPossible && absY >= 20; // 20 pixel lift threshold
            const peelCrossed = absX >= 10; // 10 pixel peel threshold

            if (!liftCrossed && !peelCrossed) {
                return;
            }

            let newMode = DragMode.NONE;

            if (liftCrossed && peelCrossed) {
                // Use ratio to determine dominant intent
                const liftRatio = absY / 20;
                const peelRatio = absX / 10;

                if (liftRatio > peelRatio) {
                    newMode = DragMode.PAIR_LIFT;
                } else {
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

        // Real clusters: horizontal only
        if ((mode === DragMode.REGULAR || mode === DragMode.PEEL) && cluster.type === 'real') {
            this.dragState.deltaWorld.y = 0;
            this.dragState.currentWorldPos.y = this.dragState.startWorldPos.y;
        }
    }

    /**
     * Update preview cluster
     */
    updatePreview() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        this.dragState.previewCluster = null;

        if (mode === DragMode.REGULAR) {
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new RealCluster(
                    this.previewId,
                    this.dragState.originalCenter.x + this.dragState.deltaWorld.x,
                    cluster.multiplicity
                );
            } else {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    this.previewId,
                    this.dragState.originalCenter.x + this.dragState.deltaWorld.x,
                    Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y),
                    cluster.pairs
                );
            }
        }

        if (this.callbacks.onPreviewUpdate && this.dragState.previewCluster) {
            this.callbacks.onPreviewUpdate(this.dragState.previewCluster);
        }
    }

    /**
     * Check proximity for merging
     */
    checkProximity() {
        // Implementation would check for nearby clusters
        // and set mergeTarget if appropriate
    }

    /**
     * Check if operation should be committed
     */
    checkCommitment() {
        const totalMove = Math.sqrt(
            this.dragState.deltaScreen.x ** 2 +
            this.dragState.deltaScreen.y ** 2
        );
        return totalMove >= 1; // Minimum 1 pixel movement
    }

    /**
     * Complete regular move operation
     */
    completeRegularMove() {
        const cluster = this.dragState.cluster;

        if (cluster.type === 'real') {
            cluster.x = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
        } else {
            cluster.real = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
            cluster.imag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
        }

        this.registry.updateCluster(cluster.id, cluster);
    }

    /**
     * Perform axis snap for conjugate pair
     */
    performAxisSnap() {
        const cluster = this.dragState.cluster;
        if (cluster.type !== 'conjugate') return;

        // Convert to real cluster
        const newReal = new RealCluster(
            null,
            cluster.real,
            2 * cluster.pairs
        );

        this.registry.addCluster(newReal);
        this.registry.removeCluster(cluster.id);
    }

    /**
     * Perform pair lift operation
     */
    performPairLift() {
        const cluster = this.dragState.cluster;
        if (cluster.type !== 'real' || cluster.multiplicity < 2) return;

        const deltaY = this.dragState.deltaWorld.y;
        this.operations.liftPair(cluster, deltaY);
    }

    /**
     * Complete peel operation
     */
    completePeel() {
        const cluster = this.dragState.cluster;

        if (cluster.type === 'real' && cluster.multiplicity > 1) {
            this.operations.peelReal(cluster, this.dragState.currentWorldPos.x);
        } else if (cluster.type === 'conjugate' && cluster.pairs > 1) {
            this.operations.peelConjugatePair(
                cluster,
                this.dragState.currentWorldPos.x,
                this.dragState.currentWorldPos.y
            );
        }
    }

    /**
     * Perform merge operations
     */
    performMerges() {
        if (!this.dragState.mergeTarget) return;

        const moving = this.dragState.cluster;
        const target = this.dragState.mergeTarget;

        if (moving.type === 'real' && target.type === 'real') {
            this.operations.mergeRealClusters(moving, target);
        } else if (moving.type === 'conjugate' && target.type === 'conjugate') {
            this.operations.mergeConjugatePairs(moving, target);
        }
    }

    /**
     * Clone a cluster
     */
    cloneCluster(cluster) {
        if (cluster.type === 'real') {
            return new RealCluster(cluster.id, cluster.x, cluster.multiplicity);
        } else {
            return new ConjugatePairCluster(cluster.id, cluster.real, cluster.imag, cluster.pairs);
        }
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GestureController, DragMode, DragState };
}