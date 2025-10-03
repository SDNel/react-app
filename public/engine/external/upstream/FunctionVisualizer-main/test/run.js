// Minimal test runner (no bundlers)
const suites = [
  require('./model-ops.test.js').tests,
  require('./controller-registry.test.js').tests,
  require('./t1-nudge-ticks.test.js').tests,
  require('./t2-inspector.test.js').tests,
  require('./t3-factorization.test.js').tests,
  require('./t3-vanhoeij-adapter.test.js').tests,
];

const run = async () => {
  let failed = 0, passed = 0;
  for (const suite of suites) {
    for (const [name, fn] of Object.entries(suite)) {
      try {
        await fn();
        console.log(`✓ ${name}`);
        passed++;
      } catch (e) {
        console.error(`✗ ${name}: ${e.message}`);
        failed++;
      }
    }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
};

run();
