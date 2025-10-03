/* Additional Node tests for controller/registry behaviors
   Run with: node test/run.js
*/
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const {
  RealCluster,
  ClusterRegistry,
  ClusterOperations
} = require('../src/core/model-and-operations.js');

const { GestureController } = require('../src/core/gesture-controller.js');

exports.tests = {
  pixel_scale_propagates_to_operations() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 50);
    const ctrl = new GestureController(reg, ops);
    ctrl.setPixelScale(123.45);
    assert(ops.pixelScale === 123.45, `operations.pixelScale should be 123.45, got ${ops.pixelScale}`);
  },

  unsubscribe_stops_notifications() {
    const reg = new ClusterRegistry();
    let count = 0;
    const unsub = reg.subscribe(() => { count++; });
    // Immediately unsubscribe
    unsub();
    reg.addCluster(new RealCluster(null, 0, 1));
    assert(count === 0, `Expected 0 notifications after unsubscribe, got ${count}`);
  },

  batch_origin_can_be_overridden_on_end() {
    const reg = new ClusterRegistry();
    let last = null;
    reg.subscribe((e) => { last = e; });
    reg.beginBatch('begin-origin');
    reg.addCluster(new RealCluster(null, 1, 1));
    reg.endBatch('end-origin');
    assert(last && last.type === 'change', 'No change emitted');
    assert(last.origin === 'end-origin', `Expected origin 'end-origin', got ${last && last.origin}`);
  },

  restore_snapshot_emits_single_batched_change() {
    const reg = new ClusterRegistry();
    // seed a few clusters
    reg.addCluster(new RealCluster(null, -1, 1));
    reg.addCluster(new RealCluster(null, 2, 1));
    const snap = reg.getSnapshot();

    // mutate registry so restore does real work
    reg.clear();

    const events = [];
    reg.subscribe(e => events.push(e));
    reg.restoreSnapshot(snap);
    assert(events.length === 1, `Expected single batched event, got ${events.length}`);
    const ev = events[0];
    assert(Array.isArray(ev.changes) && ev.changes.length === snap.items.length,
      `Expected ${snap.items.length} changes in batch, got ${ev.changes && ev.changes.length}`);
  }
};

