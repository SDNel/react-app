(function(){
  // Shared UI formatting helpers (extracted from the demo overlays)
  const TOL = 1e-10;

  function fmtNum(x){
    const v = Math.abs(x) < TOL ? 0 : x;
    const s = Number(v).toFixed(3).replace(/\.0+$/, '').replace(/(\.[1-9]*)0+$/, '$1');
    return s;
  }
  function fmtSignMag(x){
    const sign = x >= 0 ? '+' : '-';
    const mag = fmtNum(Math.abs(x));
    return { sign, mag };
  }

  // coefficients ascending → pretty polynomial string
  function fmtPoly(coeffs){
    const n = coeffs.length - 1; if (n < 0) return 'p(x) = 0';
    const parts = [];
    for (let i = n; i >= 0; i--) {
      const cRaw = coeffs[i];
      const c = Math.abs(cRaw) < TOL ? 0 : cRaw;
      if (c === 0) continue;
      const first = parts.length === 0;
      const { sign, mag } = fmtSignMag(c);
      if (i === 0) {
        parts.push(first ? (c < 0 ? '-' + mag : mag) : ` ${sign} ${mag}`);
      } else if (i === 1) {
        const coef = Math.abs(c) === 1 ? '' : mag;
        const term = `${coef}x`;
        parts.push(first ? (c < 0 ? '-' + term : term) : ` ${sign} ${term}`);
      } else {
        const coef = Math.abs(c) === 1 ? '' : mag;
        const term = `${coef}x^${i}`;
        parts.push(first ? (c < 0 ? '-' + term : term) : ` ${sign} ${term}`);
      }
    }
    return 'p(x) = ' + (parts.length ? parts.join('') : '0');
  }

  function sup(s){
    const map = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻' };
    return String(s).split('').map(ch => map[ch] || ch).join('');
  }

  function linearFactor(r, m){
    const nearZero = Math.abs(r) < TOL; const mag = fmtNum(Math.abs(r));
    let core;
    if (nearZero) core = '(x)'; else core = r >= 0 ? `(x - ${mag})` : `(x + ${mag})`;
    return m > 1 ? `${core}${sup(m)}` : core;
  }

  function quadraticFactor(a, b, k){
    // x^2 + c1 x + c0 with near‑zero simplifications for c1
    const c1 = -2 * a, c0 = a * a + b * b;
    let inner = 'x^2';
    if (Math.abs(c1) >= TOL) {
      const s1 = fmtSignMag(c1);
      const coef = Math.abs(c1) === 1 ? '' : s1.mag;
      inner += ` ${s1.sign} ${coef}x`;
    }
    const s0 = fmtSignMag(c0);
    inner += ` ${s0.sign} ${fmtNum(Math.abs(c0))}`;
    const core = `(${inner})`;
    return k > 1 ? `${core}${sup(k)}` : core;
  }

  // Registry → pretty factorization string (uses current clusters)
  function fmtFactorsFromRegistry(registry, opts={}){
    const splitComplex = !!opts.splitComplex;
    const realBuckets = [];
    for (const c of registry.clusters.values()){
      if (c.type !== 'real') continue; const x=c.x, m=c.multiplicity||1;
      let b=null; for (const bk of realBuckets){ if (Math.abs(bk.x-x)<=1e-6){ b=bk; break; } }
      if (!b) realBuckets.push({ x, m }); else { const total=b.m+m; b.x=(b.x*b.m+x*m)/total; b.m=total; }
    }
    const cpcBuckets = [];
    for (const c of registry.clusters.values()){
      if (c.type !== 'conjugate') continue; const a=c.real, b=Math.abs(c.imag), k=c.pairs||1;
      let bkt=null; for (const bk of cpcBuckets){ if (Math.abs(bk.a-a)<=1e-6 && Math.abs(bk.b-b)<=1e-6){ bkt=bk; break; } }
      if (!bkt) cpcBuckets.push({ a, b, k }); else { const total=bkt.k+k; bkt.a=(bkt.a*bkt.k+a*k)/total; bkt.b=(bkt.b*bkt.k+b*k)/total; bkt.k=total; }
    }
    realBuckets.sort((a,b)=>a.x-b.x);
    cpcBuckets.sort((u,v)=>(u.a-v.a)||(u.b-v.b));
    const f=[];
    realBuckets.forEach(b=> f.push(linearFactor(b.x, b.m)) );
    cpcBuckets.forEach(b=>{
      if (splitComplex) {
        // optional: show as linear complex factors (hidden by default in app)
        const a=b.a, mag=fmtNum(b.b); f.push(`(x - (${fmtNum(a)} + ${mag}i))${b.k>1?sup(b.k):''}`); f.push(`(x - (${fmtNum(a)} - ${mag}i))${b.k>1?sup(b.k):''}`);
      } else {
        f.push(quadraticFactor(b.a, b.b, b.k));
      }
    });
    return 'p(x) = ' + (f.length? f.join(' · ') : '1');
  }

  window.FunctionViz = window.FunctionViz || {};
  window.FunctionViz.uiFormatting = { fmtNum, fmtPoly, fmtFactorsFromRegistry };
})();

