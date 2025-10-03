/* Tests for T1: tick snapping (preview + commit) and keyboard nudge API */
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
  tick_preview_and_commit_regular_real() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 100); // 100 px per world
    const ctrl = new GestureController(reg, ops);
    ctrl.setPixelScale(100);
    ctrl.setViewportOffset(0, 0);
    ctrl.enableTicks({ xStep: 0.5, yStep: 0.25 });

    const rc = reg.addCluster(new RealCluster(null, 1.0, 1));
    const start = ctrl.worldToScreen(1.0, 0);

    // Start drag
    const started = ctrl.handleMouseDown(start.x, start.y, false, false);
    assert(started, 'Drag should start');

    // Move to world x=1.23 (preview should tick-snap to 1.0 with xStep=0.5)
    const to = ctrl.worldToScreen(1.23, 0);
    ctrl.handleMouseMove(to.x, to.y);
    const preview = ctrl.dragState.previewCluster;
    assert(preview && preview.type === 'real', 'Preview real cluster expected');
    assert(approx(preview.x, 1.0), `Preview should snap to 1.0, got ${preview.x}`);

    // Commit
    ctrl.handleMouseUp();
    const updated = reg.getCluster(rc.id);
    assert(approx(updated.x, 1.0), `Committed x should be 1.0, got ${updated.x}`);
  },

  nudge_selected_real_single_emit() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 50);
    const ctrl = new GestureController(reg, ops);
    const rc = reg.addCluster(new RealCluster(null, 0, 1));
    ctrl.setSelectedClusterId(rc.id);

    const events = [];
    reg.subscribe(e => events.push(e));
    const ok = ctrl.nudgeSelected(0.05, 0, { commit: true, origin: 'nudge' });
    assert(ok, 'nudgeSelected should return true');
    const updated = reg.getCluster(rc.id);
    assert(approx(updated.x, 0.05), `Real x should be 0.05, got ${updated.x}`);
    assert(events.length === 1, `Expected single batched change event, got ${events.length}`);
    assert(events[0].origin === 'nudge', `Expected origin 'nudge', got ${events[0].origin}`);
  },

  nudge_selected_cpc_imag_clamped_positive() {
    const reg = new ClusterRegistry();
    const ops = new ClusterOperations(reg, 100);
    const ctrl = new GestureController(reg, ops);
    ctrl.setPixelScale(100); // viewport authority: ensure controller scale matches ops
    const c = reg.addCluster(new ConjugatePairCluster(null, 0, 0.015, 1));
    ctrl.setSelectedClusterId(c.id);

    ctrl.nudgeSelected(0, -0.02, { commit: true });
    const updated = reg.getCluster(c.id);
    // pixelScale=100 -> minWorld ~ max(0.01, AxisSnap.enter(2)/100*0.5=0.01) = 0.01
    assert(approx(updated.imag, 0.01), `Imag should clamp to positive min, got ${updated.imag}`);
  }
};
