/**
 * Enhanced Cluster Registry with Batching and Event Stamps
 *
 * Based on Phase 1-4 ClusterRegistry but enhanced per ChatGPT's recommendations:
 * 1. Event stamps (origin, rev) to prevent circular updates
 * 2. Transaction batching for performance
 * 3. Single source of truth for polynomial state
 */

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
 * Transaction for batched updates
 */
class Transaction {
    constructor(registry, label = '') {
        this.registry = registry;
        this.label = label;
        this.mutations = [];
        this.committed = false;
    }

    addCluster(cluster) {
        if (this.committed) throw new Error('Transaction already committed');

        if (!cluster.id) {
            cluster.id = `cluster_${this.registry.nextId++}`;
        }

        this.mutations.push({
            type: 'add',
            clusterId: cluster.id,
            cluster: cluster
        });

        // Apply immediately to internal map
        this.registry._map.set(cluster.id, cluster);
        return cluster;
    }

    updateCluster(clusterId, updates) {
        if (this.committed) throw new Error('Transaction already committed');

        const cluster = this.registry._map.get(clusterId);
        if (!cluster) return false;

        const oldCluster = cluster.clone();
        Object.assign(cluster, updates);

        this.mutations.push({
            type: 'update',
            clusterId: clusterId,
            oldCluster: oldCluster,
            newCluster: cluster.clone(),
            updates: updates
        });

        return true;
    }

    removeCluster(clusterId) {
        if (this.committed) throw new Error('Transaction already committed');

        const cluster = this.registry._map.get(clusterId);
        if (!cluster) return false;

        this.mutations.push({
            type: 'remove',
            clusterId: clusterId,
            cluster: cluster
        });

        this.registry._map.delete(clusterId);
        return true;
    }

    commit() {
        if (this.committed) throw new Error('Transaction already committed');
        this.committed = true;

        // Create consolidated change event
        const event = {
            type: 'batch',
            label: this.label,
            mutations: this.mutations,
            timestamp: Date.now()
        };

        // Notify with batch event
        this.registry._notifyListeners(event);

        return event;
    }

    rollback() {
        if (this.committed) throw new Error('Cannot rollback committed transaction');

        // Reverse all mutations
        for (let i = this.mutations.length - 1; i >= 0; i--) {
            const mutation = this.mutations[i];

            switch (mutation.type) {
                case 'add':
                    this.registry._map.delete(mutation.clusterId);
                    break;
                case 'remove':
                    this.registry._map.set(mutation.clusterId, mutation.cluster);
                    break;
                case 'update':
                    this.registry._map.set(mutation.clusterId, mutation.oldCluster);
                    break;
            }
        }

        this.mutations = [];
    }
}

/**
 * Enhanced Cluster Registry with batching and event stamps
 */
class EnhancedClusterRegistry {
    constructor() {
        // Observer pattern support
        this._listeners = new Map();  // event -> Set<{fn, origin}>

        // Backing Map (not proxied in enhanced version)
        this._map = new Map();
        this.clusters = this._map; // Direct access for compatibility

        // Event stamping
        this._revision = 0;
        this._eventOrigin = null;

        // Transaction support
        this._activeTransaction = null;

        // ID generation
        this.nextId = 1;
    }

    /**
     * Begin a batched transaction
     * @param {string} label - Optional label for the transaction
     * @returns {Transaction} Transaction object
     */
    beginTransaction(label = '') {
        if (this._activeTransaction && !this._activeTransaction.committed) {
            throw new Error('Transaction already in progress');
        }

        this._activeTransaction = new Transaction(this, label);

        // Notify transaction start
        this._notifyListeners({
            type: 'transactionStart',
            label: label,
            timestamp: Date.now()
        });

        return this._activeTransaction;
    }

    /**
     * Execute a function within a transaction
     * @param {Function} fn - Function to execute
     * @param {string} label - Optional transaction label
     * @returns {any} Result of the function
     */
    batch(fn, label = '') {
        const tx = this.beginTransaction(label);

        try {
            const result = fn(tx);
            tx.commit();
            return result;
        } catch (error) {
            tx.rollback();
            throw error;
        }
    }

    /**
     * Add a cluster (immediate or within transaction)
     */
    addCluster(cluster, origin = null) {
        if (this._activeTransaction && !this._activeTransaction.committed) {
            return this._activeTransaction.addCluster(cluster);
        }

        if (!cluster.id) {
            cluster.id = `cluster_${this.nextId++}`;
        }

        this._map.set(cluster.id, cluster);

        this._notifyListeners({
            type: 'add',
            clusterId: cluster.id,
            cluster: cluster,
            origin: origin,
            revision: ++this._revision,
            timestamp: Date.now()
        }, origin);

        return cluster;
    }

    /**
     * Update a cluster (immediate or within transaction)
     */
    updateCluster(clusterId, updates, origin = null) {
        if (this._activeTransaction && !this._activeTransaction.committed) {
            return this._activeTransaction.updateCluster(clusterId, updates);
        }

        const cluster = this._map.get(clusterId);
        if (!cluster) return false;

        const oldCluster = cluster.clone();
        Object.assign(cluster, updates);

        this._notifyListeners({
            type: 'update',
            clusterId: clusterId,
            oldCluster: oldCluster,
            newCluster: cluster.clone(),
            updates: updates,
            origin: origin,
            revision: ++this._revision,
            timestamp: Date.now()
        }, origin);

        return true;
    }

    /**
     * Remove a cluster (immediate or within transaction)
     */
    removeCluster(clusterId, origin = null) {
        if (this._activeTransaction && !this._activeTransaction.committed) {
            return this._activeTransaction.removeCluster(clusterId);
        }

        const cluster = this._map.get(clusterId);
        if (!cluster) return false;

        this._map.delete(clusterId);

        this._notifyListeners({
            type: 'remove',
            clusterId: clusterId,
            cluster: cluster,
            origin: origin,
            revision: ++this._revision,
            timestamp: Date.now()
        }, origin);

        return true;
    }

    /**
     * Get a cluster by ID
     */
    getCluster(clusterId) {
        return this._map.get(clusterId);
    }

    /**
     * Clear all clusters
     */
    clear(origin = null) {
        const hadAny = this._map.size > 0;
        this._map.clear();
        this.nextId = 1;

        if (hadAny) {
            this._notifyListeners({
                type: 'reset',
                origin: origin,
                revision: ++this._revision,
                timestamp: Date.now()
            }, origin);
        }
    }

    /**
     * Register event listener with origin tracking
     * @param {string} event - Event type to listen for
     * @param {Function} fn - Callback function
     * @param {string} origin - Origin identifier for this listener
     * @returns {Function} Unsubscribe function
     */
    on(event, fn, origin = null) {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, new Set());
        }

        const listener = { fn, origin };
        this._listeners.get(event).add(listener);

        // Return unsubscriber
        return () => this.off(event, fn);
    }

    /**
     * Unregister event listener
     */
    off(event, fn) {
        const set = this._listeners.get(event);
        if (!set) return;

        // Find and remove listener with matching function
        for (const listener of set) {
            if (listener.fn === fn) {
                set.delete(listener);
                break;
            }
        }
    }

    /**
     * Notify listeners with origin filtering
     * @private
     */
    _notifyListeners(event, origin = null) {
        // Add origin to event if provided
        if (origin && !event.origin) {
            event.origin = origin;
        }

        // Always notify 'change' listeners
        this._dispatch('change', event);

        // Notify specific event type listeners
        if (event.type !== 'change') {
            this._dispatch(event.type, event);
        }
    }

    /**
     * Dispatch event to listeners with origin filtering
     * @private
     */
    _dispatch(eventType, payload) {
        const set = this._listeners.get(eventType);
        if (!set || set.size === 0) return;

        // Copy to tolerate handlers removing themselves
        const listeners = [...set];

        for (const listener of listeners) {
            // Skip if event origin matches listener origin (prevent circular updates)
            if (payload.origin && listener.origin && payload.origin === listener.origin) {
                continue;
            }

            try {
                listener.fn(payload);
            } catch (error) {
                console.error('Registry listener error:', error);
            }
        }
    }

    /**
     * Get total degree of all clusters
     */
    getTotalDegree() {
        let degree = 0;
        for (const cluster of this._map.values()) {
            degree += cluster.getDegreeContribution();
        }
        return degree;
    }

    /**
     * Find real clusters with minimum multiplicity
     */
    findRealClustersWithMultiplicity(minMultiplicity) {
        const results = [];
        for (const cluster of this._map.values()) {
            if (cluster.type === 'real' && cluster.multiplicity >= minMultiplicity) {
                results.push(cluster);
            }
        }
        return results;
    }

    /**
     * Find conjugate pair clusters with minimum pairs
     */
    findCPCWithPairs(minPairs) {
        const results = [];
        for (const cluster of this._map.values()) {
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
        for (const cluster of this._map.values()) {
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
     * Get summary of current state
     */
    getSummary() {
        const summary = {
            totalDegree: this.getTotalDegree(),
            clusterCount: this._map.size,
            revision: this._revision,
            realClusters: [],
            conjugatePairs: []
        };

        for (const cluster of this._map.values()) {
            if (cluster.type === 'real') {
                summary.realClusters.push(cluster.toString());
            } else {
                summary.conjugatePairs.push(cluster.toString());
            }
        }

        return summary;
    }

    /**
     * Create a snapshot for undo/redo
     */
    createSnapshot() {
        const snapshot = {
            clusters: new Map(),
            nextId: this.nextId,
            revision: this._revision
        };

        // Deep clone all clusters
        for (const [id, cluster] of this._map.entries()) {
            snapshot.clusters.set(id, cluster.clone());
        }

        return snapshot;
    }

    /**
     * Restore from snapshot
     */
    restoreSnapshot(snapshot, origin = 'undo') {
        this._map.clear();

        for (const [id, cluster] of snapshot.clusters.entries()) {
            this._map.set(id, cluster.clone());
        }

        this.nextId = snapshot.nextId;
        this._revision = snapshot.revision + 1;

        this._notifyListeners({
            type: 'restore',
            origin: origin,
            revision: this._revision,
            timestamp: Date.now()
        }, origin);
    }
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        EnhancedClusterRegistry,
        RealCluster,
        ConjugatePairCluster,
        Transaction
    };
}