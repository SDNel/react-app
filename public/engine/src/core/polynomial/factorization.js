// Factorization harness (diagnostics-only)
// Builds polynomial coefficients directly from the ClusterRegistry and returns
// a structured factor list based on clusters. Accepts an optional kernel to
// substitute a different factorization backend later (e.g., LLL/van-Hoeij).

(function(){
  const EPS = 1e-12;
  function mulLinear(coeffs, r) { // multiply by (x - r)
    const out = new Array(coeffs.length + 1).fill(0);
    for (let i = 0; i < coeffs.length; i++) {
      out[i]   += coeffs[i] * (-r);
      out[i+1] += coeffs[i];
    }
    return out;
  }

  function mulQuadratic(coeffs, q2, q1, q0) { // multiply by (x^2 + q1 x + q0)
    const out = new Array(coeffs.length + 2).fill(0);
    for (let i = 0; i < coeffs.length; i++) {
      out[i]   += coeffs[i] * q0;
      out[i+1] += coeffs[i] * q1;
      out[i+2] += coeffs[i] * q2;
    }
    return out;
  }

  function factorsFromClusters(registry) {
    const factors = [];
    for (const c of registry.clusters.values()) {
      if (c.type === 'real') {
        factors.push({ kind: 'linear', r: c.x, multiplicity: c.multiplicity });
      } else if (c.type === 'conjugate') {
        factors.push({ kind: 'quadratic', a: c.real, b: Math.abs(c.imag), pairs: c.pairs });
      }
    }
    // stable ordering: linear by r asc, then quadratic by a asc then b asc
    factors.sort((u,v) => {
      if (u.kind !== v.kind) return u.kind === 'linear' ? -1 : 1;
      if (u.kind === 'linear') return u.r - v.r;
      return (u.a - v.a) || (u.b - v.b);
    });
    return factors;
  }

  function coefficientsFromFactors(factors) {
    let coeffs = [1]; // ascending powers
    for (const f of factors) {
      if (f.kind === 'linear') {
        for (let i = 0; i < (f.multiplicity || 1); i++) coeffs = mulLinear(coeffs, f.r);
      } else if (f.kind === 'quadratic') {
        const q1 = -2 * f.a;
        const q0 = f.a * f.a + f.b * f.b;
        for (let i = 0; i < (f.pairs || 1); i++) coeffs = mulQuadratic(coeffs, 1, q1, q0);
      }
    }
    return coeffs;
  }

  // Helpers for coefficient order
  function ascToDesc(asc) { return asc.slice().reverse(); }
  function descToAsc(desc) { return desc.slice().reverse(); }

  // Parse Van Hoeij factor arrays (descending order) into canonical RC/CPC factors
  function parseVanHoeijFactors(descFactors) {
    const out = [];
    let ignoredConstants = 1;
    for (const f of descFactors || []) {
      if (!Array.isArray(f) || f.length === 0) continue;
      if (f.length === 1) { // constant/content
        ignoredConstants *= f[0];
        continue;
      }
      if (f.length === 2) {
        const a = f[0], b = f[1];
        if (Math.abs(a) < EPS) continue; // invalid
        const r = -b / a;
        out.push({ kind: 'linear', r, multiplicity: 1 });
      } else if (f.length === 3) {
        const a = f[0], b = f[1], c = f[2];
        if (Math.abs(a) < EPS) continue;
        const q1 = b / a; // monic: x^2 + q1 x + q0
        const q0 = c / a;
        const disc = q1*q1 - 4*q0;
        if (disc >= -1e-10) { // treat very small negatives as zero
          const D = Math.max(0, disc);
          const r1 = (-q1 + Math.sqrt(D)) / 2;
          const r2 = (-q1 - Math.sqrt(D)) / 2;
          out.push({ kind: 'linear', r: r1, multiplicity: 1 });
          out.push({ kind: 'linear', r: r2, multiplicity: 1 });
        } else {
          const a0 = -q1 / 2;
          const b2 = q0 - a0*a0;
          const b0 = Math.sqrt(Math.max(0, b2));
          out.push({ kind: 'quadratic', a: a0, b: Math.abs(b0), pairs: 1 });
        }
      } else {
        // Higher-degree factor: keep as-is? For now, leave numeric fallback to reconstruct.
        // We can approximate by numeric roots later if needed.
      }
    }
    // stable ordering
    out.sort((u,v) => {
      if (u.kind !== v.kind) return u.kind === 'linear' ? -1 : 1;
      if (u.kind === 'linear') return u.r - v.r;
      return (u.a - v.a) || (u.b - v.b);
    });
    return { canonical: out, constant: ignoredConstants };
  }

  function factorizeFromClusters(registry, opts = {}) {
    const wantVH = !!opts.useVanHoeij;
    const providedKernel = opts.kernel;

    // Baseline factors from registry (exact by construction)
    const baseFactors = factorsFromClusters(registry);
    const baseCoeffsAsc = coefficientsFromFactors(baseFactors);

    // Try Van Hoeij path if requested and available
    if (wantVH || providedKernel) {
      try {
        let descCoeffs = ascToDesc(baseCoeffsAsc);

        // Resolve kernel
        let runKernel = null;
        if (providedKernel) {
          if (typeof providedKernel === 'function') {
            runKernel = (desc) => providedKernel(desc);
          } else if (providedKernel && typeof providedKernel.factorPolynomial === 'function') {
            runKernel = (desc) => providedKernel.factorPolynomial(desc);
          }
        } else if (typeof window !== 'undefined' && window.VanHoeijLLL) {
          const vh = new window.VanHoeijLLL();
          runKernel = (desc) => vh.factorPolynomial(desc);
        }

        if (runKernel) {
          const kres = runKernel(descCoeffs) || {};
          if (kres && kres.success && Array.isArray(kres.factors) && kres.factors.length > 0) {
            const parsed = parseVanHoeijFactors(kres.factors);
            const coeffsAsc = coefficientsFromFactors(parsed.canonical);
            const diag = { method: 'van-hoeij-lll', constantFactor: parsed.constant };
            return { coefficients: coeffsAsc, factors: parsed.canonical, diagnostics: diag, kernel: 'van-hoeij-lll' };
          }
        }
      } catch (e) {
        // fall through to baseline
      }
    }

    // Fallback: use cluster-derived factors
    // Diagnostics summary
    let realCount = 0, pairCount = 0, degree = 0;
    for (const f of baseFactors) {
      if (f.kind === 'linear') { realCount += f.multiplicity || 1; degree += f.multiplicity || 1; }
      else { pairCount += f.pairs || 1; degree += 2 * (f.pairs || 1); }
    }
    return {
      coefficients: baseCoeffsAsc,
      factors: baseFactors,
      diagnostics: { degree, realRoots: realCount, conjugatePairs: pairCount, method: 'numeric', ts: Date.now() },
      kernel: 'numeric'
    };
  }

  const api = { factorizeFromClusters, factorsFromClusters, coefficientsFromFactors, parseVanHoeijFactors };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (typeof window !== 'undefined') {
    window.FunctionViz = window.FunctionViz || {};
    window.FunctionViz.factorization = api;
    // convenience alias
    window.FunctionViz.factorizeFromClusters = factorizeFromClusters;
  }
})();
