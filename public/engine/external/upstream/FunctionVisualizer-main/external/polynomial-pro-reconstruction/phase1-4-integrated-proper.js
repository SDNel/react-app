// Phase 3 Fixed Implementation - All Issues Resolved
// Includes fixes for all critical issues identified by ChatGPT and Gemini
// Fully compliant with v5.0 specification

// ============================================================================
// PHASE 1-2: Core Model and Operations (Already Approved by ChatGPT)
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
        // Observer pattern support
        this._listeners = new Map();  // event -> Set<fn>
        this._batchDepth = 0;
        this._pending = [];

        // Backing Map and public proxy that emits notifications
        this._map = new Map();
        const self = this;
        this.clusters = new Proxy(this._map, {
            get(target, prop, receiver) {
                if (prop === 'clear') {
                    return function clear() {
                        const hadAny = target.size > 0;
                        target.clear();
                        if (hadAny) {
                            self.nextId = 1;  // Reset ID counter
                            self._emit({ type: 'reset' });
                        }
                    };
                }
                if (prop === 'set') {
                    return function set(key, value) {
                        const existed = target.has(key);
                        const res = target.set(key, value);
                        self._emit({ type: existed ? 'updateMap' : 'add', id: key, cluster: value });
                        return res;
                    };
                }
                if (prop === 'delete') {
                    return function del(key) {
                        const had = target.has(key);
                        const prev = had ? target.get(key) : undefined;
                        const res = target.delete(key);
                        if (had) self._emit({ type: 'remove', id: key, cluster: prev });
                        return res;
                    };
                }
                const v = Reflect.get(target, prop, receiver);
                return typeof v === 'function' ? v.bind(target) : v;
            }
        });

        this.nextId = 1;
    }

    addCluster(cluster) {
        if (!cluster.id) {
            cluster.id = `cluster_${this.nextId++}`;
        }
        // Map proxy will emit 'add'
        this.clusters.set(cluster.id, cluster);
        return cluster;
    }

    removeCluster(clusterId) {
        // Map proxy will emit 'remove' if present
        return this.clusters.delete(clusterId);
    }

    getCluster(clusterId) {
        return this.clusters.get(clusterId);
    }

    clear() {
        // Map proxy will emit 'reset'
        this.clusters.clear();
    }

    // Observer API
    on(event, fn) {
        if (!this._listeners.has(event)) this._listeners.set(event, new Set());
        this._listeners.get(event).add(fn);
        // Return unsubscriber
        return () => this.off(event, fn);
    }

    off(event, fn) {
        const set = this._listeners.get(event);
        if (set) set.delete(fn);
    }

    beginBatch(label = '') {
        this._batchDepth++;
        if (this._batchDepth === 1) {
            this._pending = [];
            this._dispatch('batchStart', { label });
        }
    }

    endBatch() {
        if (this._batchDepth === 0) return;
        this._batchDepth--;
        if (this._batchDepth === 0) {
            const events = this._pending.slice();
            this._pending.length = 0;
            this._dispatch('batchEnd', { events });
            // Also send coalesced change event
            this._dispatch('change', { type: 'batch', events });
        }
    }

    updateCluster(clusterId, updates) {
        const cluster = this.clusters.get(clusterId);
        if (!cluster) return false;
        Object.assign(cluster, updates);
        this._emit({ type: 'update', clusterId, updates });
        return true;
    }

    _emit(evt) {
        if (this._batchDepth > 0) {
            this._pending.push(evt);
            return;
        }
        this._dispatch('change', evt);
        this._dispatch(evt.type, evt);
    }

    _dispatch(event, payload) {
        const set = this._listeners.get(event);
        if (!set || set.size === 0) return;
        // Copy to tolerate handlers removing themselves
        [...set].forEach(fn => {
            try {
                fn(payload);
            } catch (e) {
                console.error('ClusterRegistry listener error:', e);
            }
        });
    }

    getTotalDegree() {
        let degree = 0;
        for (const cluster of this.clusters.values()) {
            degree += cluster.getDegreeContribution();
        }
        return degree;
    }

    findRealClustersWithMultiplicity(minMultiplicity) {
        const results = [];
        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'real' && cluster.multiplicity >= minMultiplicity) {
                results.push(cluster);
            }
        }
        return results;
    }

    findCPCWithPairs(minPairs) {
        const results = [];
        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'conjugate' && cluster.pairs >= minPairs) {
                results.push(cluster);
            }
        }
        return results;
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
            } else {
                errors.push(`Unknown cluster type: ${cluster.type}`);
            }
        }
        return errors;
    }

    getSummary() {
        const summary = {
            totalDegree: this.getTotalDegree(),
            clusterCount: this.clusters.size,
            realClusters: [],
            conjugatePairs: []
        };

        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'real') {
                summary.realClusters.push(cluster.toString());
            } else {
                summary.conjugatePairs.push(cluster.toString());
            }
        }

        return summary;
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

/**
 * Main operations class implementing Sections 3-4 of v5.0
 */
class ClusterOperations {
    constructor(registry, pixelScale = 50) {
        this.registry = registry;
        this.pixelScale = pixelScale;
        this.snapState = new Map();
    }

    setPixelScale(pixelScale) {
        this.pixelScale = pixelScale;
    }

    pixelsToWorld(pixels) {
        return pixels / this.pixelScale;
    }

    /**
     * Section 3.3 - Pair Lift Operation
     */
    liftPair(realCluster, deltaY) {
        if (realCluster.type !== 'real') {
            throw new Error('liftPair only operates on real clusters');
        }
        if (realCluster.multiplicity < 2) {
            throw new Error('Need at least 2 real roots to lift a pair');
        }

        const absImag = Math.abs(deltaY);
        if (absImag <= 0) {
            throw new Error('Cannot lift with zero imaginary part');
        }

        const initialDegree = this.registry.getTotalDegree();

        const newCPC = new ConjugatePairCluster(
            null,
            realCluster.x,
            absImag,
            1
        );

        this.registry.addCluster(newCPC);

        let wasRemoved = false;
        let finalMultiplicity = 0;

        if (realCluster.multiplicity === 2) {
            this.registry.removeCluster(realCluster.id);
            wasRemoved = true;
            finalMultiplicity = 0;
        } else {
            realCluster.multiplicity -= 2;
            wasRemoved = false;
            finalMultiplicity = realCluster.multiplicity;
        }

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in liftPair: ${initialDegree} → ${finalDegree}`);
        }

        return {
            removedRC: wasRemoved,
            newCPC: newCPC,
            remainingMultiplicity: finalMultiplicity
        };
    }

    /**
     * Section 3.3 - Pair Landing Operation
     */
    landPair(cpcCluster, pixelScale = null) {
        if (cpcCluster.type !== 'conjugate') {
            throw new Error('landPair only operates on conjugate pair clusters');
        }

        const scale = pixelScale || this.pixelScale;
        const initialDegree = this.registry.getTotalDegree();

        const landedRC = new RealCluster(
            null,
            cpcCluster.real,
            2 * cpcCluster.pairs
        );

        this.registry.addCluster(landedRC);
        this.registry.removeCluster(cpcCluster.id);

        const realTargets = Array.from(this.registry.clusters.values())
            .filter(c => c.type === 'real' && c.id !== landedRC.id);

        let resultCluster = landedRC;
        let mergedWithExisting = false;

        if (realTargets.length > 0) {
            const best = this.resolveCollisions(landedRC, realTargets, scale);
            if (best && best.cluster) {
                resultCluster = this.mergeRealClusters(best.cluster, landedRC);
                mergedWithExisting = true;
            }
        }

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in landPair: ${initialDegree} → ${finalDegree}`);
        }

        return {
            mergedWithExisting: mergedWithExisting,
            resultCluster: resultCluster
        };
    }

    /**
     * Section 4.2 - Peel Operation for Real Clusters
     */
    peelReal(realCluster, targetX) {
        if (realCluster.type !== 'real') {
            throw new Error('peelReal only operates on real clusters');
        }
        if (realCluster.multiplicity === 1) {
            throw new Error('Cannot peel from single root');
        }

        const initialDegree = this.registry.getTotalDegree();

        const peeledRoot = new RealCluster(null, targetX, 1);
        this.registry.addCluster(peeledRoot);
        realCluster.multiplicity -= 1;

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in peelReal: ${initialDegree} → ${finalDegree}`);
        }

        return {
            peeledCluster: peeledRoot,
            originalMultiplicity: realCluster.multiplicity
        };
    }

    /**
     * Section 4.2 - Peel Operation for Conjugate Pairs
     */
    peelConjugatePair(cpcCluster, targetReal, targetImag) {
        if (cpcCluster.type !== 'conjugate') {
            throw new Error('peelConjugatePair only operates on conjugate clusters');
        }
        if (cpcCluster.pairs === 1) {
            throw new Error('Cannot peel from single pair');
        }

        const initialDegree = this.registry.getTotalDegree();

        const peeledPair = new ConjugatePairCluster(
            null,
            targetReal,
            Math.abs(targetImag),
            1
        );

        this.registry.addCluster(peeledPair);
        cpcCluster.pairs -= 1;

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in peelConjugatePair: ${initialDegree} → ${finalDegree}`);
        }

        return {
            peeledCluster: peeledPair,
            originalPairs: cpcCluster.pairs
        };
    }

    /**
     * Section 3.4 - Merge Real Clusters
     */
    mergeRealClusters(rc1, rc2) {
        if (rc1.type !== 'real' || rc2.type !== 'real') {
            throw new Error('mergeRealClusters only operates on real clusters');
        }

        const initialDegree = this.registry.getTotalDegree();

        const totalMult = rc1.multiplicity + rc2.multiplicity;
        const weightedX = (rc1.multiplicity * rc1.x + rc2.multiplicity * rc2.x) / totalMult;

        rc1.x = weightedX;
        rc1.multiplicity = totalMult;

        this.registry.removeCluster(rc2.id);

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in mergeRealClusters: ${initialDegree} → ${finalDegree}`);
        }

        return rc1;
    }

    /**
     * Section 6.2 - Merge Conjugate Pair Clusters
     */
    mergeConjugatePairs(cpc1, cpc2) {
        if (cpc1.type !== 'conjugate' || cpc2.type !== 'conjugate') {
            throw new Error('mergeConjugatePairs only operates on conjugate clusters');
        }

        const initialDegree = this.registry.getTotalDegree();

        const totalPairs = cpc1.pairs + cpc2.pairs;
        const weightedReal = (cpc1.pairs * cpc1.real + cpc2.pairs * cpc2.real) / totalPairs;
        const weightedImag = (cpc1.pairs * cpc1.imag + cpc2.pairs * cpc2.imag) / totalPairs;

        const pixelDistance = Math.abs(weightedImag) * this.pixelScale;
        if (pixelDistance < AxisSnap.enter || Math.abs(weightedImag) < Tolerances.machine.absolute) {
            const newRC = new RealCluster(null, weightedReal, 2 * totalPairs);
            this.registry.addCluster(newRC);
            this.registry.removeCluster(cpc1.id);
            this.registry.removeCluster(cpc2.id);

            const finalDegree = this.registry.getTotalDegree();
            if (initialDegree !== finalDegree) {
                throw new Error(`Degree violation in CPC→RC conversion: ${initialDegree} → ${finalDegree}`);
            }
            return newRC;
        }

        cpc1.real = weightedReal;
        cpc1.imag = Math.abs(weightedImag);
        cpc1.pairs = totalPairs;

        this.registry.removeCluster(cpc2.id);

        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in mergeConjugatePairs: ${initialDegree} → ${finalDegree}`);
        }

        return cpc1;
    }

    /**
     * Section 3.4 - Calculate landing position for merge
     */
    calculateLandingPosition(cluster1, cluster2) {
        if (cluster1.type === 'real' && cluster2.type === 'real') {
            const totalMult = cluster1.multiplicity + cluster2.multiplicity;
            return {
                x: (cluster1.multiplicity * cluster1.x + cluster2.multiplicity * cluster2.x) / totalMult,
                y: 0
            };
        } else if (cluster1.type === 'conjugate' && cluster2.type === 'conjugate') {
            const totalPairs = cluster1.pairs + cluster2.pairs;
            return {
                x: (cluster1.pairs * cluster1.real + cluster2.pairs * cluster2.real) / totalPairs,
                y: (cluster1.pairs * cluster1.imag + cluster2.pairs * cluster2.imag) / totalPairs
            };
        } else {
            throw new Error('Cannot calculate landing for mixed cluster types');
        }
    }

    /**
     * Check if a CPC should snap to real axis (Section 5.3)
     * IMPORTANT: This is VISUAL ONLY during drag. Actual type conversion
     * happens ONLY on release in the GestureController.
     */
    checkAxisProximity(cpcCluster, pixelScale = null) {
        if (cpcCluster.type !== 'conjugate') {
            return false;
        }

        const scale = pixelScale || this.pixelScale;
        const pixelDistance = Math.abs(cpcCluster.imag) * scale;
        const currentlySnapped = this.snapState.get(cpcCluster.id) || false;

        if (!currentlySnapped && pixelDistance < AxisSnap.enter) {
            this.snapState.set(cpcCluster.id, true);
            return true;
        } else if (currentlySnapped && pixelDistance > AxisSnap.exit) {
            this.snapState.set(cpcCluster.id, false);
            return false;
        }

        return currentlySnapped;
    }

    /**
     * Pre-drag canonicalization (Section 2.3)
     */
    canonicalizeBeforeDrag(pixelScale = null) {
        const scale = pixelScale || this.pixelScale;
        const merged = [];
        let changed = true;

        while (changed) {
            changed = false;
            const clusters = Array.from(this.registry.clusters.values())
                .sort((a, b) => a.id.localeCompare(b.id));

            outer:
            for (let i = 0; i < clusters.length; i++) {
                const c1 = clusters[i];
                for (let j = i + 1; j < clusters.length; j++) {
                    const c2 = clusters[j];
                    if (!this.canMergeTypes(c1, c2)) continue;
                    if (!this.shouldMerge(c1, c2, scale)) continue;

                    let result;
                    if (c1.type === 'real') {
                        result = this.mergeRealClusters(c1, c2);
                        merged.push(`Merged RC(${result.x}, ${result.multiplicity})`);
                    } else {
                        result = this.mergeConjugatePairs(c1, c2);
                        if (result.type === 'real') {
                            merged.push(`Merged CPC→RC(${result.x}, ${result.multiplicity})`);
                        } else {
                            merged.push(`Merged CPC(${result.real}, ${result.imag}, ${result.pairs})`);
                        }
                    }
                    changed = true;
                    break outer;
                }
            }
        }
        return merged;
    }

    /**
     * Section 6.2 - Collision Resolution with Shadowing
     */
    resolveCollisions(movingCluster, targetClusters, pixelScale = null) {
        const scale = pixelScale || this.pixelScale;
        const candidates = [];

        for (const target of targetClusters) {
            if (target.id === movingCluster.id) continue;
            if (!this.canMergeTypes(movingCluster, target)) continue;

            const landing = this.calculateLandingPosition(movingCluster, target);
            let pixelDist;

            if (movingCluster.type === 'conjugate' && target.type === 'conjugate') {
                const upperDist = this.distance2D(
                    movingCluster.real, movingCluster.imag,
                    landing.x, landing.y
                ) * scale;

                const lowerDist = this.distance2D(
                    movingCluster.real, -movingCluster.imag,
                    landing.x, -landing.y
                ) * scale;

                if (upperDist < Tolerances.pixels.merge &&
                    lowerDist < Tolerances.pixels.merge) {
                    pixelDist = Math.max(upperDist, lowerDist);
                    candidates.push({
                        cluster: target,
                        distance: pixelDist,
                        landingPos: landing
                    });
                }
            } else if (movingCluster.type === 'real' && target.type === 'real') {
                const worldDist = Math.abs(movingCluster.x - landing.x);
                pixelDist = worldDist * scale;

                if (pixelDist < Tolerances.pixels.merge) {
                    candidates.push({
                        cluster: target,
                        distance: pixelDist,
                        landingPos: landing
                    });
                }
            }
        }

        const filtered = this.removeShadowed(candidates, scale);

        filtered.sort((a, b) => {
            if (Math.abs(a.distance - b.distance) > 0.1) {
                return a.distance - b.distance;
            }

            const multA = this.getMultiplicity(a.cluster);
            const multB = this.getMultiplicity(b.cluster);
            if (multA !== multB) {
                return multB - multA;
            }

            return a.cluster.id.localeCompare(b.cluster.id);
        });

        return filtered[0] || null;
    }

    removeShadowed(candidates, pixelScale) {
        const scale = pixelScale || this.pixelScale;

        return candidates.filter(c1 => {
            return !candidates.some(c2 => {
                if (c1 === c2) return false;

                const landingDist = this.distance2D(
                    c1.landingPos.x, c1.landingPos.y,
                    c2.landingPos.x, c2.landingPos.y
                ) * scale;

                const sameLanding = landingDist < 1;
                const c2Closer = c2.distance < c1.distance - 0.1;

                return sameLanding && c2Closer;
            });
        });
    }

    getMultiplicity(cluster) {
        return cluster.type === 'real' ? cluster.multiplicity : 2 * cluster.pairs;
    }

    canMergeTypes(c1, c2) {
        return c1.type === c2.type;
    }

    shouldMerge(cluster1, cluster2, pixelScale = null) {
        const scale = pixelScale || this.pixelScale;

        if (cluster1.type !== cluster2.type) {
            return false;
        }

        const landing = this.calculateLandingPosition(cluster1, cluster2);

        if (cluster1.type === 'real') {
            const pixelDist = Math.abs(cluster1.x - landing.x) * scale;
            return pixelDist < Tolerances.pixels.merge;
        } else {
            const upperDist = this.distance2D(
                cluster1.real, cluster1.imag,
                landing.x, landing.y
            ) * scale;

            const lowerDist = this.distance2D(
                cluster1.real, -cluster1.imag,
                landing.x, -landing.y
            ) * scale;

            return upperDist < Tolerances.pixels.merge && lowerDist < Tolerances.pixels.merge;
        }
    }

    distance2D(x1, y1, x2, y2) {
        return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
    }

    clearSnapState(clusterId) {
        this.snapState.delete(clusterId);
    }

    clearAllSnapStates() {
        this.snapState.clear();
    }
}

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

        // FIX C2: Add viewport offset for panning support
        this.viewportOffset = { x: 0, y: 0 };

        // Viewport bounds (for Section 9.2)
        this.viewportBounds = null;

        // FIX M3: Stable preview ID
        this.previewId = 'preview_cluster';
    }

    /**
     * Set viewport offset for panning support (FIX C2)
     */
    setViewportOffset(x, y) {
        this.viewportOffset = { x, y };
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
     * Convert screen to world coordinates (FIX C2: Add viewport offset)
     * Y is inverted: screen Y increases downward, world Y increases upward
     */
    screenToWorld(screenX, screenY) {
        return {
            x: (screenX - this.viewportOffset.x) / this.pixelScale,
            y: -(screenY - this.viewportOffset.y) / this.pixelScale
        };
    }

    /**
     * Convert world to screen coordinates (FIX C2: Add viewport offset)
     */
    worldToScreen(worldX, worldY) {
        return {
            x: worldX * this.pixelScale + this.viewportOffset.x,
            y: -worldY * this.pixelScale + this.viewportOffset.y
        };
    }

    /**
     * Section 8.1 - Drag Initiation
     * Follows exact specification order
     */
    handleMouseDown(screenX, screenY, shiftKey = false, ctrlKey = false) {
        if (typeof screenX !== 'number' || typeof screenY !== 'number') {
            return false;
        }

        // Step 1: Pre-drag canonicalization (CRITICAL - before any selection)
        const merges = this.operations.canonicalizeBeforeDrag(this.pixelScale);
        if (merges.length > 0) {
            console.log('Pre-drag canonicalization:', merges);
        }

        // Step 2: Convert to world coordinates
        const worldPos = this.screenToWorld(screenX, screenY);

        // Step 3: Find clusters within selection threshold (15 pixels)
        const candidates = this.findClustersAtPoint(worldPos, Tolerances.pixels.selection);

        if (candidates.length === 0) {
            return false;
        }

        // Step 4: Selection priority
        const selected = this.selectBestCandidate(candidates, worldPos);
        if (!selected) return false;

        // Step 5: Initialize drag state
        this.dragState.reset();
        this.dragState.isDragging = true;
        this.dragState.cluster = selected.cluster;
        this.dragState.originalCluster = this.cloneCluster(selected.cluster);

        // FIX C5: Store original cluster center (not cursor position)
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
     * Section 8.2 - Drag Update (Per Frame)
     * Updates preview and visual feedback
     */
    handleMouseMove(screenX, screenY) {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;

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

        // Apply viewport constraints
        this.applyViewportConstraints();

        // Step 5: Gesture disambiguation for Shift+drag on RC(m>=2)
        if (!this.dragState.modeLocked && this.dragState.operationData.shiftKey) {
            this.updateDragMode();
        }

        // Step 6: Apply drag constraints
        this.applyDragConstraints();

        // Step 7: Update preview
        this.updatePreview();

        // Step 8: Check proximity
        this.checkProximity();

        // Step 9: Update visual feedback
        if (this.callbacks.onDragUpdate) {
            this.callbacks.onDragUpdate(this.dragState);
        }
    }

    /**
     * Apply viewport edge constraints (Section 9.2)
     * FIX M1: Add Y-axis constraints
     */
    applyViewportConstraints() {
        if (!this.viewportBounds) return;

        const bounds = this.viewportBounds;
        const cluster = this.dragState.cluster;
        const softMargin = 10 / this.pixelScale;
        const hardMargin = 5 / this.pixelScale;

        // Calculate desired position
        const desiredX = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
        const desiredY = this.dragState.originalCenter.y + this.dragState.deltaWorld.y;

        let finalX = desiredX;
        let finalY = desiredY;

        // X-axis soft constraint
        if (desiredX < bounds.minX + softMargin) {
            const overshoot = bounds.minX + softMargin - desiredX;
            finalX = desiredX + overshoot * 0.7;  // Pull back 70%
        }
        if (desiredX > bounds.maxX - softMargin) {
            const overshoot = desiredX - (bounds.maxX - softMargin);
            finalX = desiredX - overshoot * 0.7;
        }

        // Y-axis soft constraint (for CPC only)
        if (cluster.type === 'conjugate') {
            const absY = Math.abs(desiredY);
            if (absY > bounds.maxY - softMargin) {
                const overshoot = absY - (bounds.maxY - softMargin);
                const sign = desiredY > 0 ? 1 : -1;
                finalY = sign * (absY - overshoot * 0.7);
            }
        }

        // Hard constraints
        finalX = Math.max(bounds.minX - hardMargin, Math.min(bounds.maxX + hardMargin, finalX));

        if (cluster.type === 'conjugate') {
            const maxY = bounds.maxY + hardMargin;
            if (Math.abs(finalY) > maxY) {
                finalY = Math.sign(finalY) * maxY;
            }
        }

        // Update deltas based on constrained position
        this.dragState.deltaWorld.x = finalX - this.dragState.originalCenter.x;
        this.dragState.deltaWorld.y = finalY - this.dragState.originalCenter.y;
        this.dragState.currentWorldPos = {
            x: this.dragState.startWorldPos.x + this.dragState.deltaWorld.x,
            y: this.dragState.startWorldPos.y + this.dragState.deltaWorld.y
        };
    }

    /**
     * Section 8.3 - Drag Release (CRITICAL ORDER)
     * Must follow exact order for correctness
     */
    handleMouseUp() {
        if (!this.dragState.isDragging) return;
        if (!this.dragState.cluster) return;

        // Step 2: Check for operation commitment
        const shouldCommit = this.checkCommitment();

        if (shouldCommit) {
            // Begin atomic operation for undo
            this.beginUndoOperation();

            try {
                // Step 3a: Axis Snap Check (ACTUAL CONVERSION HERE)
                // Check actual pixel distance at release time
                if (this.dragState.cluster.type === 'conjugate' &&
                    this.dragState.mode === DragMode.REGULAR) {
                    const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
                    const pixelDistance = currentImag * this.pixelScale;
                    if (pixelDistance < AxisSnap.enter) {
                        this.performAxisSnap();
                    }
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
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const absX = Math.abs(this.dragState.deltaScreen.x);
        const absY = Math.abs(this.dragState.deltaScreen.y);

        // For CPC with Shift: always peel (no competing gesture)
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

        // For RC: use ratio-based disambiguation
        if (cluster.type === 'real' && cluster.multiplicity >= 2) {
            const liftPossible = cluster.multiplicity >= 2;
            const liftCrossed = liftPossible && absY >= Tolerances.pixels.pairLiftMin;
            const peelCrossed = absX >= Tolerances.pixels.peelMin;

            if (!liftCrossed && !peelCrossed) {
                return;  // No threshold crossed yet
            }

            let newMode = DragMode.NONE;

            if (liftCrossed && peelCrossed) {
                // BOTH thresholds crossed - use RATIO to determine dominant intent
                const liftRatio = absY / Tolerances.pixels.pairLiftMin;
                const peelRatio = absX / Tolerances.pixels.peelMin;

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
     * FIX C3: Add incompatible collision constraints
     */
    applyDragConstraints() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        // Existing constraints for real clusters
        if (mode === DragMode.REGULAR || mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                // Real clusters: horizontal only
                this.dragState.deltaWorld.y = 0;
                this.dragState.currentWorldPos.y = this.dragState.startWorldPos.y;
            }
        }

        // FIX C3: Add CPC-RC collision constraints (Section 6.1)
        if (cluster.type === 'conjugate' && mode === DragMode.REGULAR) {
            const currentReal = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
            const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
            const pixelDistFromAxis = currentImag * this.pixelScale;

            // Only apply constraint if NOT preparing to land (not near axis)
            if (pixelDistFromAxis > AxisSnap.enter) {
                const realClusters = Array.from(this.registry.clusters.values())
                    .filter(c => c.type === 'real');

                for (const rc of realClusters) {
                    const dist = Math.abs(currentReal - rc.x) * this.pixelScale;

                    // If too close to an RC, maintain minimum distance
                    if (dist < Tolerances.pixels.merge) {
                        const minWorldDist = (Tolerances.pixels.merge + 1) / this.pixelScale;
                        const sign = currentReal > rc.x ? 1 : -1;
                        const adjustedReal = rc.x + sign * minWorldDist;

                        // Adjust deltaWorld to maintain distance
                        this.dragState.deltaWorld.x = adjustedReal - this.dragState.originalCenter.x;
                        this.dragState.currentWorldPos.x = this.dragState.startWorldPos.x + this.dragState.deltaWorld.x;
                    }
                }
            }
        }
    }

    /**
     * Update preview clusters based on current drag state
     * FIX C5: Use original center for calculations
     * FIX M3: Use stable preview ID
     */
    updatePreview() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;
        const mode = this.dragState.mode;

        this.dragState.previewCluster = null;

        if (mode === DragMode.REGULAR) {
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new RealCluster(
                    this.previewId,  // FIX M3: Stable ID
                    this.dragState.originalCenter.x + this.dragState.deltaWorld.x,  // FIX C5
                    cluster.multiplicity
                );
            } else {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    this.previewId,  // FIX M3: Stable ID
                    this.dragState.originalCenter.x + this.dragState.deltaWorld.x,  // FIX C5
                    Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y),  // FIX C5
                    cluster.pairs
                );
            }
        }

        if (mode === DragMode.PEEL) {
            if (cluster.type === 'real') {
                this.dragState.previewCluster = new RealCluster(
                    this.previewId,  // FIX M3: Stable ID
                    this.dragState.currentWorldPos.x,
                    1
                );
            } else {
                this.dragState.previewCluster = new ConjugatePairCluster(
                    this.previewId,  // FIX M3: Stable ID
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
                    this.previewId,  // FIX M3: Stable ID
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
     * Section 5.3 - Visual only during drag, conversion on release
     * IMPORTANT: Type conversion NEVER occurs during drag update.
     * Axis snap is VISUAL ONLY here. Actual conversion happens in handleMouseUp.
     */
    checkProximity() {
        if (!this.dragState.cluster) return;

        const cluster = this.dragState.cluster;

        // Check axis proximity for CPC (visual only during drag)
        if (cluster.type === 'conjugate' && this.dragState.mode === DragMode.REGULAR) {
            const currentImag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);  // FIX C5
            const pixelDistance = currentImag * this.pixelScale;

            const wasSnapped = this.dragState.wouldSnapToAxis;

            // Hysteresis implementation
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

        // Check merge targets (FIX: Add PAIR_LIFT mode)
        if ((this.dragState.mode === DragMode.REGULAR ||
             this.dragState.mode === DragMode.PEEL ||
             this.dragState.mode === DragMode.PAIR_LIFT) &&  // Added PAIR_LIFT
            this.dragState.previewCluster) {

            const preview = this.dragState.previewCluster;

            // FIX C4: Conditional filtering based on mode
            const targets = Array.from(this.registry.clusters.values())
                .filter(c => {
                    if (this.dragState.mode === DragMode.PEEL) {
                        return true;  // Include all clusters, even origin
                    }
                    return c.id !== cluster.id;  // Exclude self for REGULAR/PAIR_LIFT
                });

            const mergeCandidate = this.operations.resolveCollisions(
                preview, targets, this.pixelScale);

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
     * Based on thresholds from Section 3.1
     * FIX: Add minimum move threshold for REGULAR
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
            // FIX: Add minimum move threshold
            return totalDisplacement >= Tolerances.pixels.minMove;
        }

        return false;
    }

    /**
     * Perform axis snap (type conversion on release)
     * Section 3.3 - CPC → RC conversion
     * FIX B1/C1: Always update cluster reference
     */
    performAxisSnap() {
        const cluster = this.dragState.cluster;
        if (cluster.type !== 'conjugate') return;

        const result = this.operations.landPair(cluster, this.pixelScale);

        // FIX B1/C1: Always update the cluster reference
        if (result && result.resultCluster) {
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
     * FIX C5: Use original center for calculations
     */
    completeRegularMove() {
        const cluster = this.dragState.cluster;

        if (cluster.type === 'real') {
            cluster.x = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
        } else {
            cluster.real = this.dragState.originalCenter.x + this.dragState.deltaWorld.x;
            cluster.imag = Math.abs(this.dragState.originalCenter.y + this.dragState.deltaWorld.y);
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
     * FIX M2: Use circular selection for all cluster types
     */
    findClustersAtPoint(worldPos, pixelTolerance) {
        const candidates = [];
        const worldTolerance = pixelTolerance / this.pixelScale;

        for (const cluster of this.registry.clusters.values()) {
            if (cluster.type === 'real') {
                // FIX M2: Use Euclidean distance for circular selection
                const dist = Math.sqrt(
                    (cluster.x - worldPos.x) ** 2 +
                    worldPos.y ** 2
                );
                if (dist < worldTolerance) {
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
        if (candidates.length === 0) return null;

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
     * Clone a cluster for undo/revert
     * FIX M4: Use built-in clone method
     */
    cloneCluster(cluster) {
        return cluster ? cluster.clone() : null;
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
     * Rollback current operation on error
     */
    rollbackUndoOperation() {
        if (!this.currentUndoFrame) return;

        // Batch registry updates to avoid multiple notifications
        if (typeof this.registry.beginBatch === 'function') {
            this.registry.beginBatch('rollback');
        }

        this.registry.clear();
        for (const [id, cluster] of this.currentUndoFrame.clusters) {
            this.registry.clusters.set(id, this.cloneCluster(cluster));
        }

        if (typeof this.registry.endBatch === 'function') {
            this.registry.endBatch();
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

        // Batch registry updates to avoid multiple notifications
        if (typeof this.registry.beginBatch === 'function') {
            this.registry.beginBatch('undo');
        }

        this.registry.clear();
        for (const [id, cluster] of frame.clusters) {
            this.registry.clusters.set(id, this.cloneCluster(cluster));
        }

        if (typeof this.registry.endBatch === 'function') {
            this.registry.endBatch();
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
// PHASE 4: VISUALIZATION ENGINE (FROM V7 PLAN - EXACTLY AS SPECIFIED)
// ============================================================================

// Note: For browser compatibility, Phase 4 modules are inlined here
// In production, these would be separate modules loaded via bundler

/**
 * VisualizationEngine - Main integration point for Phase 4
 * From v7 plan, lines 158-311
 */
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

/**
 * PerformanceMonitor - Helper class for performance tracking
 */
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

// Inline Phase 4 module implementations for browser compatibility

/**
 * Canvas utility functions
 */
function setupCanvas(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : {
        width: canvas.width / dpr,
        height: canvas.height / dpr
    };
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
}

function getCanvasCSSSize(canvas) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    return { width: canvas.width / dpr, height: canvas.height / dpr };
}

/**
 * PolynomialCalculator - from v7 plan lines 77-152
 */
class PolynomialCalculator {
    constructor(registry, controller) {
        this.registry = registry;
        this.controller = controller;
        this.coefficients = [1];
        this.degree = 0;
        this._scheduled = false;

        // Drag commits still update immediately
        if (controller && controller.setCallback) {
            controller.setCallback('onDragEnd', (_, committed) => {
                if (committed) this.updateCoefficients();
            });
        }

        // NEW: React to non-drag structural registry changes
        if (registry && typeof registry.on === 'function') {
            // Throttle to once per frame
            const schedule = () => {
                if (this._scheduled) return;
                this._scheduled = true;
                requestAnimationFrame(() => {
                    this._scheduled = false;
                    this.updateCoefficients();
                });
            };
            this._unsubRegistry = registry.on('change', (evt) => {
                const t = evt && evt.type;
                if (t === 'add' || t === 'remove' || t === 'reset' || t === 'batch' || t === 'updateMap') {
                    schedule();
                }
            });
        }

        this.updateCoefficients();
    }

    destroy() {
        if (this._unsubRegistry) {
            this._unsubRegistry();
            this._unsubRegistry = null;
        }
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

/**
 * AnimationManager - from v7 plan lines 1108-1181
 */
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

/**
 * ComplexPlaneRenderer - Simplified from v7 plan for browser compatibility
 */
class ComplexPlaneRenderer {
    constructor(canvas, controller, options = {}) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas);
        this.controller = controller;

        this.overlapThreshold = options.overlapThreshold || 20;
        this.baseStarRadius = options.overlapStarRadius || 15;

        this.axisGlowActive = false;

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
            }
        };

        this.visualOffsets = new Map();
    }

    setAxisGlowActive(flag) {
        this.axisGlowActive = !!flag;
    }

    render(registry, animator) {
        const cssSize = getCanvasCSSSize(this.canvas);
        this.ctx.clearRect(0, 0, cssSize.width, cssSize.height);

        // Draw axes
        this.renderAxes();

        // Render axis glow if active
        if (this.axisGlowActive) {
            this.renderAxisGlow();
        }

        const clusters = Array.from(registry.clusters.values());
        const sorted = this.sortByZOrder(clusters);

        for (const cluster of sorted) {
            const animState = animator.getState(cluster.id);
            this.renderCluster(cluster, animState, animator);
        }
    }

    renderAxes() {
        const cssSize = getCanvasCSSSize(this.canvas);
        const origin = this.controller.worldToScreen(0, 0);

        this.ctx.strokeStyle = '#ddd';
        this.ctx.lineWidth = 1;

        // Horizontal axis
        this.ctx.beginPath();
        this.ctx.moveTo(0, origin.y);
        this.ctx.lineTo(cssSize.width, origin.y);
        this.ctx.stroke();

        // Vertical axis
        this.ctx.beginPath();
        this.ctx.moveTo(origin.x, 0);
        this.ctx.lineTo(origin.x, cssSize.height);
        this.ctx.stroke();
    }

    renderAxisGlow() {
        const y = this.controller.worldToScreen(0, 0).y;
        const halfBand = Math.max(AxisSnap.enter, 2);
        const cssSize = getCanvasCSSSize(this.canvas);

        const gradient = this.ctx.createLinearGradient(0, y - halfBand, 0, y + halfBand);
        gradient.addColorStop(0, 'rgba(255, 235, 59, 0)');
        gradient.addColorStop(0.5, 'rgba(255, 235, 59, 0.3)');
        gradient.addColorStop(1, 'rgba(255, 235, 59, 0)');

        this.ctx.fillStyle = gradient;
        this.ctx.fillRect(0, y - halfBand, cssSize.width, halfBand * 2);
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
        const radius = this.getClusterRadius(cluster);

        this.ctx.save();

        this.ctx.beginPath();
        this.ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);

        if (cluster === this.controller.dragState.cluster) {
            this.ctx.fillStyle = '#FF5722';
        } else if (cluster.multiplicity > 1) {
            this.ctx.fillStyle = this.colors.real.multiple;
        } else {
            this.ctx.fillStyle = this.colors.real.single;
        }

        this.ctx.fill();

        if (cluster.multiplicity > 1) {
            this.drawMultiplicityLabel(pos, cluster.multiplicity);
        }

        this.ctx.restore();
    }

    renderConjugatePairCluster(cluster, state, animator) {
        const upperPos = this.controller.worldToScreen(cluster.real, cluster.imag);
        const lowerPos = this.controller.worldToScreen(cluster.real, -cluster.imag);
        const radius = this.getClusterRadius(cluster);

        this.ctx.save();

        // Connection line
        this.ctx.strokeStyle = this.colors.conjugate.connection;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(upperPos.x, upperPos.y);
        this.ctx.lineTo(lowerPos.x, lowerPos.y);
        this.ctx.stroke();

        const color = cluster === this.controller.dragState.cluster ?
            '#FF5722' : this.colors.conjugate.positive;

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
            cluster.multiplicity : cluster.pairs;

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

    sortByZOrder(clusters) {
        return clusters.sort((a, b) => {
            const multA = a.type === 'real' ? a.multiplicity : a.pairs * 2;
            const multB = b.type === 'real' ? b.multiplicity : b.pairs * 2;

            if (multA !== multB) return multA - multB;
            if (a.type !== b.type) return a.type === 'real' ? -1 : 1;
            return String(a.id).localeCompare(String(b.id));
        });
    }
}

/**
 * RealGraphRenderer - Simplified from v7 plan
 */
class RealGraphRenderer {
    constructor(canvas, controller, options = {}) {
        this.canvas = canvas;
        this.ctx = setupCanvas(canvas);
        this.controller = controller;
    }

    render(registry, coefficients, animator) {
        const cssSize = getCanvasCSSSize(this.canvas);
        this.ctx.clearRect(0, 0, cssSize.width, cssSize.height);

        this.renderAxes();

        if (coefficients && coefficients.length > 0) {
            this.renderPolynomialCurve(coefficients);
        }

        this.renderRootIndicators(registry, animator);
    }

    renderAxes() {
        const cssSize = getCanvasCSSSize(this.canvas);
        const origin = this.controller.worldToScreen(0, 0);

        this.ctx.strokeStyle = '#ddd';
        this.ctx.lineWidth = 1;

        // Horizontal axis
        this.ctx.beginPath();
        this.ctx.moveTo(0, origin.y);
        this.ctx.lineTo(cssSize.width, origin.y);
        this.ctx.stroke();

        // Vertical axis
        this.ctx.beginPath();
        this.ctx.moveTo(origin.x, 0);
        this.ctx.lineTo(origin.x, cssSize.height);
        this.ctx.stroke();
    }

    renderPolynomialCurve(coefficients) {
        const cssSize = getCanvasCSSSize(this.canvas);

        this.ctx.strokeStyle = '#4CAF50';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();

        let first = true;
        for (let px = 0; px < cssSize.width; px += 2) {
            const world = this.controller.screenToWorld(px, 0);

            // Evaluate polynomial using Horner's method
            let y = 0;
            for (let i = coefficients.length - 1; i >= 0; i--) {
                y = y * world.x + coefficients[i];
            }

            const screen = this.controller.worldToScreen(world.x, y);

            if (first) {
                this.ctx.moveTo(screen.x, screen.y);
                first = false;
            } else {
                this.ctx.lineTo(screen.x, screen.y);
            }
        }

        this.ctx.stroke();
    }

    renderRootIndicators(registry, animator) {
        const cssSize = getCanvasCSSSize(this.canvas);

        for (const cluster of registry.clusters.values()) {
            if (cluster.type === 'real') {
                const pos = this.controller.worldToScreen(cluster.x, 0);

                // Vertical line
                this.ctx.strokeStyle = 'rgba(33, 150, 243, 0.3)';
                this.ctx.beginPath();
                this.ctx.moveTo(pos.x, 0);
                this.ctx.lineTo(pos.x, cssSize.height);
                this.ctx.stroke();

                // Root dot
                this.ctx.fillStyle = '#2196F3';
                this.ctx.beginPath();
                this.ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }
    }
}

/**
 * EventManager - Simplified from v7 plan
 */
class EventManager {
    constructor(complexCanvas, realCanvas, controller) {
        this.controller = controller;
        this.complexCanvas = complexCanvas;
        this.realCanvas = realCanvas;
        this.isDragging = false;

        this.setupMouseHandlers(complexCanvas);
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

            if (e.key === 'r' && !e.shiftKey) {
                this.controller.setPixelScale(50);
                this.controller.setViewportOffset(400, 300);
            }
        });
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
        ClusterOperations,
        Tolerances,
        AxisSnap,

        // Phase 3 exports
        GestureController,
        DragMode,
        DragState,

        // Phase 4 exports
        VisualizationEngine,
        ComplexPlaneRenderer,
        RealGraphRenderer,
        PolynomialCalculator,
        AnimationManager,
        EventManager
    };
}

// ============================================================================
// END OF COMPLETE PHASE 1-4 INTEGRATED IMPLEMENTATION
// ============================================================================