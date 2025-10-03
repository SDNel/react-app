/* Minimal Node tests for src/core/model-and-operations.js
   Run with: node test/run.js
*/
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const approx = (a, b, eps=1e-9) => Math.abs(a-b) <= eps;

const {
  RealCluster,
  ConjugatePairCluster,
  ClusterRegistry,
  ClusterOperations,
  Tolerances,
  AxisSnap
} = require('../src/core/model-and-operations.js');

exports.tests = {
  observer_batched_once() {
    const reg = new ClusterRegistry();
    const events = [];
    reg.subscribe(e => events.push(e));
    reg.beginBatch('ui');
    reg.addCluster(new RealCluster(null, 0, 1));
    reg.addCluster(new RealCluster(null, 1, 1));
    reg.endBatch('ui');
    const ev = events.pop();
    assert(ev && ev.type === 'change', 'No change event after batch');
    assert(ev.origin === 'ui', 'Origin not propagated');
    assert(Array.isArray(ev.changes) && ev.changes.length >= 2, 'Batched changes not collected');
  },

  observer_unbatched_once_per_op() {
    const reg = new ClusterRegistry();
    const events = [];
    reg.subscribe(e => events.push(e));
    reg.addCluster(new RealCluster(null, 0, 1));
    reg.addCluster(new RealCluster(null, 1, 1));
    assert(events.length === 2, `Expected 2 emissions, got ${events.length}`);
  },

  observer_undo_redo_emit_once() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 50);
    const ctrl = new (require('../src/core/gesture-controller.js')).GestureController(reg, ops);
    reg.addCluster(new RealCluster(null, 0, 1));

    // Build a change and commit a history entry
    ctrl.beginUndoOperation();
    reg.beginBatch('ui');
    reg.addCluster(new RealCluster(null, 2, 1));
    reg.endBatch('ui');
    ctrl.commitUndoOperation();

    const events = [];
    reg.subscribe(e => events.push(e));
    ctrl.undo();
    const afterUndo = events.length;
    assert(afterUndo === 1, `Undo should emit once, got ${afterUndo}`);
    events.length = 0;
    ctrl.redo();
    const afterRedo = events.length;
    assert(afterRedo === 1, `Redo should emit once, got ${afterRedo}`);
  },
  degree_preservation_basic() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 100);
    reg.addCluster(new RealCluster(null, 0, 4));
    const before = reg.getTotalDegree();

    // Lift a pair (consumes 2 real roots)
    const rc = Array.from(reg.clusters.values())[0];
    ops.liftPair(rc, 0.5); // imag = 0.5
    assert(reg.getTotalDegree() === before, 'Degree not preserved after liftPair');

    // Peel a real
    const rc2 = Array.from(reg.clusters.values()).find(c => c.type === 'real');
    ops.peelReal(rc2, rc2.x + 1);
    assert(reg.getTotalDegree() === before, 'Degree not preserved after peelReal');
  },

  merge_real_weighted_mean() {
    const reg = new ClusterRegistry();
    reg.addCluster(new RealCluster(null, 0, 2));
    reg.addCluster(new RealCluster(null, 4, 2));
    const ops = new ClusterOperations(reg, 50);
    const [rc1, rc2] = Array.from(reg.clusters.values());
    const merged = ops.mergeRealClusters(rc1, rc2);
    assert(approx(merged.x, 2), `Weighted mean x expected 2, got ${merged.x}`);
    assert(merged.multiplicity === 4, 'Merged multiplicity incorrect');
  },

  cpc_should_merge_gating() {
    const reg = new ClusterRegistry();
    const c1 = reg.addCluster(new ConjugatePairCluster(null, 0, 0.1, 1));
    const c2 = reg.addCluster(new ConjugatePairCluster(null, 0.05, 0.1, 1));
    const ops = new ClusterOperations(reg, 100); // 100 px per world unit
    // Landing position between them -> both halves within threshold
    assert(ops.shouldMerge(c1, c2, 100), 'CPC should merge when both halves within threshold');

    // Move c2 far vertically so lower half is outside threshold
    c2.imag = 0.3; // 0.2 world -> 20 px, beyond default 10px merge
    assert(!ops.shouldMerge(c1, c2, 100), 'CPC should not merge when one half is outside threshold');
  },

  land_pair_merges_into_existing_rc() {
    const reg = new ClusterRegistry();
    const rc = reg.addCluster(new RealCluster(null, 1, 2));
    const cpc = reg.addCluster(new ConjugatePairCluster(null, 1, 0.2, 1));
    const ops = new ClusterOperations(reg, 100);
    const before = reg.getTotalDegree();
    const result = ops.landPair(cpc, 100);
    assert(result && result.resultCluster, 'landPair did not return a result cluster');
    assert(reg.getTotalDegree() === before, 'Degree changed after landPair');
    const merged = result.resultCluster;
    assert(merged.type === 'real', 'Result should be real after landing');
    assert(merged.multiplicity === 4, 'Expected multiplicity 4 after merge (2 existing + 2 from CPC)');
    assert(approx(merged.x, 1), `Merged x should be 1, got ${merged.x}`);
  }
};
