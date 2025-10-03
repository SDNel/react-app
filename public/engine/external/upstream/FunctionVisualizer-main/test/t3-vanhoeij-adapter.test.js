/* Tests for Van Hoeij adapter without touching external sources */
const assert = (c, m) => { if (!c) throw new Error(m); };
const approxArr = (a,b,eps=1e-9)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=eps);

const { RealCluster, ConjugatePairCluster, ClusterRegistry } = require('../src/core/model-and-operations.js');
const { factorizeFromClusters, coefficientsFromFactors } = require('../src/core/polynomial/factorization.js');

exports.tests = {
  vanhoeij_stub_adapter_parses_linear_and_quadratic() {
    const reg = new ClusterRegistry();
    // (x - 1)(x^2 + 4x + 5)  → roots: 1 and (-2 ± i)
    reg.addCluster(new RealCluster(null, 1, 1));
    reg.addCluster(new ConjugatePairCluster(null, -2, 1, 1));

    // stub kernel returns descending factors [[1,-1], [1,4,5]]
    const stubKernel = {
      factorPolynomial: (descCoeffs) => ({ success: true, factors: [[1,-1],[1,4,5]] })
    };
    const res = factorizeFromClusters(reg, { useVanHoeij: true, kernel: stubKernel });
    assert(res && res.kernel === 'van-hoeij-lll', 'Expected van-hoeij-lll kernel tag');
    // Expect one linear r=1 and one CPC at a=-2,b=1 (order not guaranteed)
    const hasRC1 = res.factors.some(f => f.kind==='linear' && Math.abs(f.r-1)<=1e-9);
    const hasCPC = res.factors.some(f => f.kind==='quadratic' && Math.abs(f.a+2)<=1e-9 && Math.abs(f.b-1)<=1e-9);
    assert(hasRC1 && hasCPC, 'Expected RC(1) and CPC(-2,1)');
    const recomposed = coefficientsFromFactors(res.factors);
    // ascending coeffs for x^3 + 3x^2 + x - 5 → [-5, 1, 3, 1]
    assert(approxArr(recomposed, [-5,1,3,1]), `Recomposition mismatch: ${JSON.stringify(recomposed)}`);
  }
};

