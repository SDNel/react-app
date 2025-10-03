/* Tests for T3: Factorization harness (diagnostics-only) */
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const approxArr = (a, b, eps=1e-9) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i=0;i<a.length;i++) if (Math.abs(a[i]-b[i])>eps) return false;
  return true;
};

const { RealCluster, ConjugatePairCluster, ClusterRegistry } = require('../src/core/model-and-operations.js');
const { factorizeFromClusters, coefficientsFromFactors, factorsFromClusters } = require('../src/core/polynomial/factorization.js');

exports.tests = {
  factors_multiply_back_to_coeffs() {
    const reg = new ClusterRegistry();
    reg.addCluster(new RealCluster(null, 1, 1));     // (x - 1)
    reg.addCluster(new ConjugatePairCluster(null, -2, 1.5, 1)); // x^2 + 4x + (4 + 2.25)

    const res = factorizeFromClusters(reg);
    const factors = res.factors;
    const coeffsFromFactors = coefficientsFromFactors(factors);
    const coeffsFromHarness = res.coefficients;
    assert(approxArr(coeffsFromFactors, coeffsFromHarness, 1e-10), 'Factors must multiply back to coefficients');
  },

  deterministic_ordering() {
    const reg = new ClusterRegistry();
    reg.addCluster(new ConjugatePairCluster(null, 0, 1, 1));
    reg.addCluster(new RealCluster(null, -1, 1));
    reg.addCluster(new RealCluster(null, 2, 1));
    const f1 = factorsFromClusters(reg).map(f => f.kind+JSON.stringify(f));
    const f2 = factorsFromClusters(reg).map(f => f.kind+JSON.stringify(f));
    assert(JSON.stringify(f1) === JSON.stringify(f2), 'Factor ordering should be stable');
  }
};

