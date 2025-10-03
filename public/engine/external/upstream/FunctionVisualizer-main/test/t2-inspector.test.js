/* Tests for T2: Numeric Inspector (applyEdits) */
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const approx = (a, b, eps=1e-9) => Math.abs(a-b) <= eps;

const {
  RealCluster,
  ConjugatePairCluster,
  ClusterRegistry,
  ClusterOperations,
} = require('../src/core/model-and-operations.js');

const { GestureController } = require('../src/core/gesture-controller.js');

exports.tests = {
  inspector_edit_real_x_batched_once() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 50);
    const ctrl = new GestureController(reg, ops);
    const rc = reg.addCluster(new RealCluster(null, 1.0, 2));
    ctrl.setSelectedClusterId(rc.id);

    const events = [];
    reg.subscribe(e => events.push(e));
    const ok = ctrl.applyEdits({ x: 2.5 }, 'inspector');
    assert(ok, 'applyEdits should return true');
    const updated = reg.getCluster(rc.id);
    assert(approx(updated.x, 2.5), `x should be 2.5, got ${updated.x}`);
    assert(updated.multiplicity === 2, 'Multiplicity must be preserved');
    assert(events.length === 1, `Single batched change expected, got ${events.length}`);
    assert(events[0].origin === 'inspector', `Origin should be 'inspector', got ${events[0].origin}`);
  },

  inspector_edit_cpc_ab_clamped_b_positive() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 100);
    const ctrl = new GestureController(reg, ops);
    const c = reg.addCluster(new ConjugatePairCluster(null, 0.5, 0.2, 1));
    ctrl.setSelectedClusterId(c.id);

    const events = [];
    reg.subscribe(e => events.push(e));
    const ok = ctrl.applyEdits({ a: 1.25, b: -0.001 }, 'inspector');
    assert(ok, 'applyEdits should return true');
    const updated = reg.getCluster(c.id);
    assert(approx(updated.real, 1.25), `a should be 1.25, got ${updated.real}`);
    const minWorld = Math.max(1 / ctrl.pixelScale, (2 / ctrl.pixelScale) * 0.5); // AxisSnap.enter is 2
    assert(updated.imag >= minWorld && updated.imag > 0, `b must be clamped positive >= ${minWorld}, got ${updated.imag}`);
    assert(events.length === 1, `Single batched change expected, got ${events.length}`);
    assert(events[0].origin === 'inspector', `Origin should be 'inspector', got ${events[0].origin}`);
  },
};

