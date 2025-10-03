/*
===============================================================================
PHASE 1-2 IMPLEMENTATION - FIXED VERSION FOR REVIEW
===============================================================================

This file contains the COMPLETE FIXED implementation of v5.0 Phases 1-2,
addressing ALL issues identified in the Gemini and ChatGPT reviews.

CONTENTS:
1. Cluster Model (cluster-model.js) - Core data structures
2. Cluster Operations (cluster-operations.js) - All transformations and operations

FIXES IMPLEMENTED:
- ChatGPT C1: Fixed findNearestRealMergeTarget pixel tolerance logic
- ChatGPT C2: Added dynamic pixel scale support throughout
- ChatGPT M1: Fixed liftPair return value tracking bug
- ChatGPT M2: Simplified peelReal logic
- ChatGPT M3: Consistent error handling (throw instead of return null)
- Gemini C2: Added zero imaginary check in mergeConjugatePairs with RC conversion
- Gemini C3: Implemented missing canonicalizeBeforeDrag and collision resolution
- Gemini M1: Full hysteresis implementation for axis snapping

All operations now preserve degree invariants and use consistent pixel-based
distance calculations with proper tolerance handling.

Date: September 2025
Status: Ready for Phase 3 integration
===============================================================================
*/

//==============================================================================
// PART 1: CLUSTER MODEL - Core Data Structures for v5.0 Specification
// Section 2: Cluster Model Architecture
//==============================================================================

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

    /**
     * Get the degree contribution of this cluster
     */
    getDegreeContribution() {
        return this.multiplicity;
    }

    /**
     * Clone this cluster with optional overrides
     */
    clone(overrides = {}) {
        return new RealCluster(
            overrides.id || this.id,
            overrides.x !== undefined ? overrides.x : this.x,
            overrides.multiplicity || this.multiplicity
        );
    }

    /**
     * String representation for debugging
     */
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

    /**
     * Get the degree contribution of this cluster (2k for k pairs)
     */
    getDegreeContribution() {
        return 2 * this.pairs;
    }

    /**
     * Get upper half position (positive imaginary)
     */
    getUpperHalf() {
        return { x: this.real, y: this.imag };
    }

    /**
     * Get lower half position (negative imaginary)
     */
    getLowerHalf() {
        return { x: this.real, y: -this.imag };
    }

    /**
     * Clone this cluster with optional overrides
     */
    clone(overrides = {}) {
        return new ConjugatePairCluster(
            overrides.id || this.id,
            overrides.real !== undefined ? overrides.real : this.real,
            overrides.imag !== undefined ? overrides.imag : this.imag,
            overrides.pairs || this.pairs
        );
    }

    /**
     * String representation for debugging
     */
    toString() {
        return `CPC(${this.real.toFixed(3)}, ${this.imag.toFixed(3)}, ${this.pairs})`;
    }
}

/**
 * Cluster Registry - manages all clusters and enforces invariants
 * Section 2.3 of specification
 */
class ClusterRegistry {
    constructor() {
        this.clusters = new Map();
        this.nextId = 1;
    }

    /**
     * Add a cluster to the registry
     */
    addCluster(cluster) {
        // Ensure unique ID
        if (!cluster.id) {
            cluster.id = `cluster_${this.nextId++}`;
        }

        this.clusters.set(cluster.id, cluster);
        return cluster;
    }

    /**
     * Remove a cluster from the registry
     */
    removeCluster(clusterId) {
        return this.clusters.delete(clusterId);
    }

    /**
     * Get a cluster by ID
     */
    getCluster(clusterId) {
        return this.clusters.get(clusterId);
    }

    /**
     * Clear all clusters
     */
    clear() {
        this.clusters.clear();
        this.nextId = 1;
    }

    /**
     * Get total degree (sum of all multiplicities)
     * This is a core invariant that must be preserved
     */
    getTotalDegree() {
        let degree = 0;
        for (const cluster of this.clusters.values()) {
            degree += cluster.getDegreeContribution();
        }
        return degree;
    }

    /**
     * Pre-drag canonicalization (Section 2.3)
     * Merge any clusters within merge threshold BEFORE drag starts
     */
    canonicalizeBeforeDrag(mergeThreshold = 10) {
        // This will be implemented with the operations module
        // For now, just log that it would be called
        console.log('canonicalizeBeforeDrag called - implementation pending operations module');
    }

    /**
     * Find all real clusters with at least the specified multiplicity
     */
    findRealClustersWithMultiplicity(minMultiplicity) {
        const results = [];
        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'real' && cluster.multiplicity >= minMultiplicity) {
                results.push(cluster);
            }
        }
        return results;
    }

    /**
     * Find all conjugate pair clusters with at least the specified pairs
     */
    findCPCWithPairs(minPairs) {
        const results = [];
        for (const cluster of this.clusters.values()) {
            if (cluster.type === 'conjugate' && cluster.pairs >= minPairs) {
                results.push(cluster);
            }
        }
        return results;
    }

    /**
     * Validate all invariants
     */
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

    /**
     * Get a summary of all clusters for debugging
     */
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

//==============================================================================
// PART 2: CLUSTER OPERATIONS - Core transformations for v5.0 Specification
// Sections 3-4: State transitions and operations
// FIXED VERSION: Addresses all issues from Gemini and ChatGPT review
//==============================================================================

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
    // Machine precision for internal calculations (Section 5.1)
    machine: {
        absolute: Number.EPSILON,  // ~2.2e-16
        relative: 1e-14
    }
};

// CRITICAL: Single unified axis snap definition
const AxisSnap = {
    enter: 2,   // Pixels to snap to real axis
    exit: 5     // Pixels to leave real axis (hysteresis)
};

/**
 * Main operations class implementing Sections 3-4 of v5.0
 * FIXED: Now properly handles pixel scaling throughout
 */
class ClusterOperations {
    constructor(registry, pixelScale = 50) {
        this.registry = registry;
        this.pixelScale = pixelScale;  // FIX C1/C2: Dynamic pixel scale
        this.snapState = new Map();    // FIX M1: Track hysteresis state per cluster
    }

    /**
     * Set the current pixel scale (zoom level)
     */
    setPixelScale(pixelScale) {
        this.pixelScale = pixelScale;
    }

    /**
     * Convert pixels to world coordinates (Section 3.1)
     */
    pixelsToWorld(pixels) {
        return pixels / this.pixelScale;
    }

    /**
     * Section 3.3 - Pair Lift Operation
     * RC(x, m) → RC(x, m-2) + CPC(x, |Δy_world|, 1)
     * Precondition: m ≥ 2
     * FIXED: Return value bug (ChatGPT M1)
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

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Create the new CPC at the same x position
        const newCPC = new ConjugatePairCluster(
            null,  // Auto-assign ID
            realCluster.x,
            absImag,
            1  // Single pair
        );

        // Add the new CPC to registry
        this.registry.addCluster(newCPC);

        // FIX M1: Track removal before modifying
        let wasRemoved = false;
        let finalMultiplicity = 0;

        // Reduce the real cluster multiplicity
        if (realCluster.multiplicity === 2) {
            // Remove the real cluster entirely
            this.registry.removeCluster(realCluster.id);
            wasRemoved = true;
            finalMultiplicity = 0;
        } else {
            // Reduce multiplicity by 2
            realCluster.multiplicity -= 2;
            wasRemoved = false;
            finalMultiplicity = realCluster.multiplicity;
        }

        // Verify degree preservation
        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in liftPair: ${initialDegree} → ${finalDegree}`);
        }

        return {
            removedRC: wasRemoved,  // FIX: Use tracked value
            newCPC: newCPC,
            remainingMultiplicity: finalMultiplicity  // FIX: Use tracked value
        };
    }

    /**
     * Section 3.3 - Pair Landing Operation
     * CPC(a, b, k) → RC(a, 2k)
     * FIXED: Now properly applies weighted mean when merging (ChatGPT C1)
     */
    landPair(cpcCluster, pixelScale = null) {
        if (cpcCluster.type !== 'conjugate') {
            throw new Error('landPair only operates on conjugate pair clusters');
        }

        // Use provided scale or instance default
        const scale = pixelScale || this.pixelScale;

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Create new real cluster from CPC
        const landedRC = new RealCluster(
            null,  // Auto-assign ID
            cpcCluster.real,
            2 * cpcCluster.pairs  // 2k roots
        );

        // Add the landed RC to registry
        this.registry.addCluster(landedRC);

        // Remove the CPC
        this.registry.removeCluster(cpcCluster.id);

        // FIX C1: Find and merge with nearby RC using weighted mean
        const mergeTarget = this.findNearestRealMergeTarget(landedRC, scale);

        let resultCluster = landedRC;
        let mergedWithExisting = false;

        if (mergeTarget) {
            // Apply weighted mean merge (Section 3.4)
            resultCluster = this.mergeRealClusters(mergeTarget, landedRC);
            mergedWithExisting = true;
        }

        // Verify degree preservation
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
     * FIX C2: Find nearest real cluster for merging using proper pixel tolerance
     */
    findNearestRealMergeTarget(cluster, pixelScale = null) {
        const scale = pixelScale || this.pixelScale;
        const worldTolerance = this.pixelsToWorld(Tolerances.pixels.merge);

        let nearest = null;
        let minDistance = Infinity;

        for (const candidate of this.registry.clusters.values()) {
            if (candidate.type !== 'real' || candidate.id === cluster.id) {
                continue;
            }

            const worldDistance = Math.abs(candidate.x - cluster.x);
            const pixelDistance = worldDistance * scale;

            // Use pixel-based threshold (same as shouldMerge)
            if (pixelDistance < Tolerances.pixels.merge && worldDistance < minDistance) {
                nearest = candidate;
                minDistance = worldDistance;
            }
        }

        return nearest;
    }

    /**
     * Section 4.2 - Peel Operation for Real Clusters
     * RC(x, m) → RC(x, 1) + RC(x, m-1)
     * FIXED: Simplified logic, consistent error handling
     */
    peelReal(realCluster, targetX) {
        if (realCluster.type !== 'real') {
            throw new Error('peelReal only operates on real clusters');
        }

        if (realCluster.multiplicity === 1) {
            throw new Error('Cannot peel from single root');  // FIX M3: Throw instead of return null
        }

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Create new single root at target position
        const peeledRoot = new RealCluster(
            null,  // Auto-assign ID
            targetX,
            1
        );

        this.registry.addCluster(peeledRoot);

        // FIX M2: Simplified - just decrement
        realCluster.multiplicity -= 1;

        // Verify degree preservation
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
     * CPC(a, b, k) → CPC(a, b, 1) + CPC(a, b, k-1)
     * FIXED: Consistent error handling
     */
    peelConjugatePair(cpcCluster, targetReal, targetImag) {
        if (cpcCluster.type !== 'conjugate') {
            throw new Error('peelConjugatePair only operates on conjugate clusters');
        }

        if (cpcCluster.pairs === 1) {
            throw new Error('Cannot peel from single pair');  // FIX M3: Throw instead of return null
        }

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Create new single pair at target position
        const peeledPair = new ConjugatePairCluster(
            null,  // Auto-assign ID
            targetReal,
            Math.abs(targetImag),  // Always store as positive
            1
        );

        this.registry.addCluster(peeledPair);

        // Reduce original cluster
        cpcCluster.pairs -= 1;

        // Verify degree preservation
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
     * Uses weighted mean: x̄ = (m₁x₁ + m₂x₂)/(m₁ + m₂)
     */
    mergeRealClusters(rc1, rc2) {
        if (rc1.type !== 'real' || rc2.type !== 'real') {
            throw new Error('mergeRealClusters only operates on real clusters');
        }

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Calculate weighted mean position
        const totalMult = rc1.multiplicity + rc2.multiplicity;
        const weightedX = (rc1.multiplicity * rc1.x + rc2.multiplicity * rc2.x) / totalMult;

        // Update first cluster with merged properties
        rc1.x = weightedX;
        rc1.multiplicity = totalMult;

        // Remove second cluster
        this.registry.removeCluster(rc2.id);

        // Verify degree preservation
        const finalDegree = this.registry.getTotalDegree();
        if (initialDegree !== finalDegree) {
            throw new Error(`Degree violation in mergeRealClusters: ${initialDegree} → ${finalDegree}`);
        }

        return rc1;
    }

    /**
     * Section 6.2 - Merge Conjugate Pair Clusters
     * Uses weighted mean for both real and imaginary parts
     * FIX C2 (Gemini): Check for zero imaginary and convert to RC if needed
     */
    mergeConjugatePairs(cpc1, cpc2) {
        if (cpc1.type !== 'conjugate' || cpc2.type !== 'conjugate') {
            throw new Error('mergeConjugatePairs only operates on conjugate clusters');
        }

        // Store initial degree for verification
        const initialDegree = this.registry.getTotalDegree();

        // Calculate weighted mean position
        const totalPairs = cpc1.pairs + cpc2.pairs;
        const weightedReal = (cpc1.pairs * cpc1.real + cpc2.pairs * cpc2.real) / totalPairs;
        const weightedImag = (cpc1.pairs * cpc1.imag + cpc2.pairs * cpc2.imag) / totalPairs;

        // FIX C2 (Gemini): Check if imaginary part is effectively zero
        const pixelDistance = Math.abs(weightedImag) * this.pixelScale;
        if (pixelDistance < AxisSnap.enter || Math.abs(weightedImag) < Tolerances.machine.absolute) {
            // Convert to real cluster instead
            const newRC = new RealCluster(
                null,
                weightedReal,
                2 * totalPairs  // Total roots
            );

            this.registry.addCluster(newRC);
            this.registry.removeCluster(cpc1.id);
            this.registry.removeCluster(cpc2.id);

            // Verify degree preservation
            const finalDegree = this.registry.getTotalDegree();
            if (initialDegree !== finalDegree) {
                throw new Error(`Degree violation in CPC→RC conversion: ${initialDegree} → ${finalDegree}`);
            }

            return newRC;  // Return the real cluster
        }

        // Update first cluster with merged properties
        cpc1.real = weightedReal;
        cpc1.imag = Math.abs(weightedImag);  // Always positive
        cpc1.pairs = totalPairs;

        // Remove second cluster
        this.registry.removeCluster(cpc2.id);

        // Verify degree preservation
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
            // Real + Real: weighted mean
            const totalMult = cluster1.multiplicity + cluster2.multiplicity;
            return {
                x: (cluster1.multiplicity * cluster1.x + cluster2.multiplicity * cluster2.x) / totalMult,
                y: 0
            };
        } else if (cluster1.type === 'conjugate' && cluster2.type === 'conjugate') {
            // Complex + Complex: weighted mean of both components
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
     * FIX M1 (Gemini): Implement full hysteresis logic
     */
    checkAxisProximity(cpcCluster, pixelScale = null) {
        if (cpcCluster.type !== 'conjugate') {
            return false;
        }

        const scale = pixelScale || this.pixelScale;
        const pixelDistance = Math.abs(cpcCluster.imag) * scale;

        // Get current state (or false if not tracked)
        const currentlySnapped = this.snapState.get(cpcCluster.id) || false;

        // Implement hysteresis
        if (!currentlySnapped && pixelDistance < AxisSnap.enter) {
            this.snapState.set(cpcCluster.id, true);
            return true;  // Should show snap feedback
        } else if (currentlySnapped && pixelDistance > AxisSnap.exit) {
            this.snapState.set(cpcCluster.id, false);
            return false;  // Should remove snap feedback
        }

        return currentlySnapped;  // Maintain current state
    }

    /**
     * Pre-drag canonicalization (Section 2.3)
     * FIX C3 (Gemini): Properly implement canonicalization
     * Merge any clusters within merge threshold BEFORE drag starts
     */
    canonicalizeBeforeDrag(pixelScale = null) {
        const scale = pixelScale || this.pixelScale;
        const merged = [];
        const processed = new Set();

        // Sort clusters for deterministic processing
        const clusters = Array.from(this.registry.clusters.values())
            .sort((a, b) => a.id.localeCompare(b.id));

        for (const cluster1 of clusters) {
            if (processed.has(cluster1.id)) continue;

            for (const cluster2 of clusters) {
                if (cluster1.id === cluster2.id || processed.has(cluster2.id)) continue;

                // Check if they can and should merge
                if (this.shouldMerge(cluster1, cluster2, scale)) {
                    if (cluster1.type === 'real' && cluster2.type === 'real') {
                        this.mergeRealClusters(cluster1, cluster2);
                        processed.add(cluster2.id);
                        merged.push(`Merged RC(${cluster1.x}, ${cluster1.multiplicity})`);
                    } else if (cluster1.type === 'conjugate' && cluster2.type === 'conjugate') {
                        const result = this.mergeConjugatePairs(cluster1, cluster2);
                        processed.add(cluster2.id);

                        // Check if it became an RC due to zero imaginary
                        if (result.type === 'real') {
                            merged.push(`Merged CPC→RC(${result.x}, ${result.multiplicity})`);
                        } else {
                            merged.push(`Merged CPC(${result.real}, ${result.imag}, ${result.pairs})`);
                        }
                    }
                }
            }
        }

        return merged;
    }

    /**
     * Section 6.2 - Collision Resolution with Shadowing
     * FIX C3 (Gemini): Implement missing collision resolution logic
     */
    resolveCollisions(movingCluster, targetClusters, pixelScale = null) {
        const scale = pixelScale || this.pixelScale;
        const candidates = [];

        // Calculate landing positions for each potential merge
        for (const target of targetClusters) {
            if (target.id === movingCluster.id) continue;
            if (!this.canMergeTypes(movingCluster, target)) continue;

            const landing = this.calculateLandingPosition(movingCluster, target);
            let pixelDist;

            // For CPC merges, use consistent metric (Section 6.2)
            if (movingCluster.type === 'conjugate' && target.type === 'conjugate') {
                const upperDist = this.distance2D(
                    movingCluster.real, movingCluster.imag,
                    target.real, target.imag
                ) * scale;

                const lowerDist = this.distance2D(
                    movingCluster.real, -movingCluster.imag,
                    target.real, -target.imag
                ) * scale;

                // Gate: both must be within threshold
                if (upperDist < Tolerances.pixels.merge &&
                    lowerDist < Tolerances.pixels.merge) {
                    // Distance metric: use larger for tie-breaking
                    pixelDist = Math.max(upperDist, lowerDist);
                    candidates.push({
                        cluster: target,
                        distance: pixelDist,
                        landingPos: landing
                    });
                }
            } else if (movingCluster.type === 'real' && target.type === 'real') {
                const worldDist = Math.abs(movingCluster.x - target.x);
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

        // Remove shadowed candidates (Section 6.2)
        const filtered = this.removeShadowed(candidates, scale);

        // Sort by tie-breaking rules
        filtered.sort((a, b) => {
            // Primary: shortest pixel distance
            if (Math.abs(a.distance - b.distance) > 0.1) {
                return a.distance - b.distance;
            }

            // Secondary: higher total multiplicity
            const multA = this.getMultiplicity(a.cluster);
            const multB = this.getMultiplicity(b.cluster);
            if (multA !== multB) {
                return multB - multA;
            }

            // Tertiary: lowest cluster ID
            return a.cluster.id.localeCompare(b.cluster.id);
        });

        return filtered[0] || null;
    }

    /**
     * Remove shadowed candidates (Section 6.2)
     */
    removeShadowed(candidates, pixelScale) {
        const scale = pixelScale || this.pixelScale;

        return candidates.filter(c1 => {
            return !candidates.some(c2 => {
                if (c1 === c2) return false;

                // Check if landing positions are within 1 pixel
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

    /**
     * Get multiplicity/degree contribution of a cluster
     */
    getMultiplicity(cluster) {
        return cluster.type === 'real' ? cluster.multiplicity : 2 * cluster.pairs;
    }

    /**
     * Check if two cluster types can merge
     */
    canMergeTypes(c1, c2) {
        // Can only merge same types
        return c1.type === c2.type;
    }

    /**
     * Check if two clusters should merge based on pixel distance
     * Now uses consistent pixel-based logic
     */
    shouldMerge(cluster1, cluster2, pixelScale = null) {
        const scale = pixelScale || this.pixelScale;

        if (cluster1.type !== cluster2.type) {
            return false;  // Can't merge different types
        }

        if (cluster1.type === 'real') {
            const pixelDist = Math.abs(cluster1.x - cluster2.x) * scale;
            return pixelDist < Tolerances.pixels.merge;
        } else {
            // For CPC: both halves must be within threshold (Section 6.2)
            const upperDist = this.distance2D(
                cluster1.real, cluster1.imag,
                cluster2.real, cluster2.imag
            ) * scale;

            const lowerDist = this.distance2D(
                cluster1.real, -cluster1.imag,
                cluster2.real, -cluster2.imag
            ) * scale;

            return upperDist < Tolerances.pixels.merge && lowerDist < Tolerances.pixels.merge;
        }
    }

    /**
     * Helper: 2D distance calculation
     */
    distance2D(x1, y1, x2, y2) {
        return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
    }

    /**
     * Clear snap state for a cluster (e.g., when drag ends)
     */
    clearSnapState(clusterId) {
        this.snapState.delete(clusterId);
    }

    /**
     * Clear all snap states
     */
    clearAllSnapStates() {
        this.snapState.clear();
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        RealCluster,
        ConjugatePairCluster,
        ClusterRegistry,
        ClusterOperations,
        Tolerances,
        AxisSnap
    };
}