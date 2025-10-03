const EPS = 1e-10

export function descToAsc(desc: number[]) { return desc.slice().reverse() }
export function ascToDesc(asc: number[]) { return asc.slice().reverse() }

function sanitizeDesc(arr: number[]) {
  const out = (arr||[]).map(Number).filter(v=>Number.isFinite(v))
  while (out.length>1 && Math.abs(out[0])<1e-12) out.shift()
  return out.length? out : [0]
}

// Synthetic division by (x - r) for DESC arrays
export function divideByLinearDesc(desc: number[], r: number) {
  const n = desc.length-1; if (n<=0) return { quotient:[0], remainder:desc[0]||0 }
  const q = new Array(desc.length-1).fill(0)
  let carry = desc[0]; q[0] = carry
  for (let i=1;i<n;i++){ carry = desc[i] + carry * r; q[i] = carry }
  const rem = desc[n] + carry * r
  return { quotient:q, remainder:rem }
}

// Polynomial long division for DESC arrays
export function longDivideDesc(N: number[], D: number[]) {
  N = sanitizeDesc(N.slice()); D = sanitizeDesc(D.slice())
  if (D.length===1 && Math.abs(D[0])<EPS) throw new Error('Denominator is zero polynomial')
  const degN = N.length-1, degD = D.length-1
  if (degN < degD) return { quotient:[0], remainder:N.slice() }
  const Q = new Array(degN-degD+1).fill(0)
  let R = N.slice()
  const a = D[0]
  for (let k=0;k<=degN-degD;k++){
    const i = k
    const leadR = R[i]
    const c = leadR / a; Q[i] = c
    for (let j=0;j<D.length;j++) R[i+j] -= c*D[j]
  }
  while (R.length>1 && Math.abs(R[0])<1e-12) R.shift()
  return { quotient:Q, remainder:R }
}

function numericFactors(desc: number[]) {
  const asc = descToAsc(desc)
  const roots: any[] = (window as any).PolynomialMath?.findAllRoots ? (window as any).PolynomialMath.findAllRoots(asc) : []
  const tolIm = 1e-9, tolRe = 1e-6
  const real: number[] = [], pos:any[] = [], neg:any[] = []
  for (const r of roots){ const re = Number((r as any).re||0), im = Number((r as any).im||0); if (Math.abs(im)<=tolIm) real.push(re); else if (im>0) pos.push({re,im}); else neg.push({re,im}) }
  const rcBuckets: any[] = []; real.sort((a,b)=>a-b).forEach(x=>{ let b=null; for(const bk of rcBuckets){ if(Math.abs(bk.r-x)<=tolRe){b=bk;break;} } if(!b) rcBuckets.push({r:x,multiplicity:1}); else b.multiplicity++; })
  pos.sort((a,b)=>a.re-b.re); neg.sort((a,b)=>a.re-b.re); const used=new Array(neg.length).fill(false); const cpcs:any[]=[]
  pos.forEach(p=>{ let j=-1,bd=Infinity; for(let k=0;k<neg.length;k++){ if(used[k]) continue; const n=neg[k]; const d=(p.re-n.re)**2+(p.im+n.im)**2; if(d<bd){bd=d;j=k;} } if(j>=0){ used[j]=true; const a=(p.re+neg[j].re)/2, b=(Math.abs(p.im)+Math.abs(neg[j].im))/2; cpcs.push({a,b,k:1}); } else { cpcs.push({a:p.re,b:Math.abs(p.im),k:1}); } })
  for(let k=0;k<neg.length;k++) if(!used[k]){ const n=neg[k]; cpcs.push({a:n.re,b:Math.abs(n.im),k:1}); }
  const list:any[]=[]
  rcBuckets.forEach(bk=> list.push({kind:'linear', r:bk.r, multiplicity:bk.multiplicity}))
  cpcs.forEach(bk=> list.push({kind:'quadratic', a:bk.a, b:Math.abs(bk.b), pairs:bk.k}))
  list.sort((u,v)=> u.kind===v.kind ? (u.kind==='linear' ? (u.r - v.r) : ((u.a-v.a)||(u.b-v.b))) : (u.kind==='linear'?-1:1))
  return list
}

function compressFactors(list: any[]) {
  const out: any[] = []
  for (const f of list){
    if (f.kind === 'linear'){
      const r = f.r, m = f.multiplicity || 1
      const ex = out.find(x => x.kind==='linear' && Math.abs(x.r-r)<=1e-12)
      if (ex) ex.multiplicity += m; else out.push({ kind:'linear', r, multiplicity:m })
    } else {
      const a=f.a, b=Math.abs(f.b), k=f.pairs||1
      const ex = out.find(x => x.kind==='quadratic' && Math.abs(x.a-a)<=1e-12 && Math.abs(x.b-b)<=1e-12)
      if (ex) ex.pairs += k; else out.push({ kind:'quadratic', a, b, pairs:k })
    }
  }
  out.sort((u,v)=> u.kind===v.kind ? (u.kind==='linear' ? (u.r - v.r) : ((u.a-v.a)||(u.b-v.b))) : (u.kind==='linear'?-1:1))
  return out
}

function tryVanHoeij(desc: number[]) {
  try{
    const VH = (window as any).VanHoeijLLL
    if (!VH) return null
    const vh = new VH()
    const res = vh.factorPolynomial(desc)
    if (res && res.success && Array.isArray(res.factors) && res.factors.length){
      // Minimal parse: keep factors as-is; leave analysis to numeric path otherwise
      return null
    }
  }catch{}
  return null
}

function formatFactorList(factors: any[], scalar=1) {
  const sup = (s: any)=>{ const map:any={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻'}; return String(s).split('').map((ch:string)=>map[ch]||ch).join('') }
  const fmtNum=(x:number)=>{ const v=Math.abs(x)<1e-10?0:x; return Number(v).toFixed(3).replace(/\.0+$/, '').replace(/(\.[1-9]*)0+$/, '$1') }
  const linear=(r:number,m:number)=>{ const near=Math.abs(r)<1e-10; const mag = fmtNum(Math.abs(r)); const core = near? '(x)' : (r>=0?`(x - ${mag})`:`(x + ${mag})`); return m>1? `${core}${sup(m)}`: core }
  const quad=(a:number,b:number,k:number)=>{ const c1=-2*a, c0=a*a+b*b; let inner=`x^2`; if(Math.abs(c1)>=1e-10){ const s=c1>=0?'+':'-'; const mag=fmtNum(Math.abs(c1)); const coef=Math.abs(c1)===1?'':mag; inner+=` ${s} ${coef}x`; } const s0=c0>=0?'+':'-'; inner+=` ${s0} ${fmtNum(Math.abs(c0))}`; const core=`(${inner})`; return k>1? `${core}${sup(k)}`: core }
  const parts: string[] = []
  const grouped = compressFactors(factors)
  if (Math.abs(scalar-1)>1e-12) parts.push(fmtNum(scalar))
  for(const f of grouped){ if(f.kind==='linear') parts.push(linear(f.r, f.multiplicity||1)); else parts.push(quad(f.a, Math.abs(f.b), f.pairs||1)); }
  return parts.length? parts.join(' · ') : '1'
}

function evaluateDesc(desc:number[], x:number){ let y=0; for(let i=0;i<desc.length;i++){ y = y*x + desc[i] } return y }

export function analyzeRational(N_desc_in: number[], D_desc_in: number[]) {
  const N_desc = sanitizeDesc(N_desc_in)
  const D_desc = sanitizeDesc(D_desc_in)
  const numDeg = N_desc.length-1, denDeg = D_desc.length-1

  const attemptNumLLL = tryVanHoeij(N_desc)
  const attemptDenLLL = tryVanHoeij(D_desc)
  const fNum = attemptNumLLL || numericFactors(N_desc)
  const fDen = attemptDenLLL || numericFactors(D_desc)
  const fNumAgg = compressFactors(fNum)
  const fDenAgg = compressFactors(fDen)

  // Determine leading scale so reconstruction preserves constant factors
  const monicFrom = (facts:any[]) => {
    let asc=[1]
    const mulLin=(coeffs:number[],r:number)=>{ const out=new Array(coeffs.length+1).fill(0); for(let i=0;i<coeffs.length;i++){ out[i]+=coeffs[i]*(-r); out[i+1]+=coeffs[i]; } return out }
    const mulQuad=(coeffs:number[],a:number,b:number)=>{ const q1=-2*a, q0=a*a+b*b; const out=new Array(coeffs.length+2).fill(0); for(let i=0;i<coeffs.length;i++){ out[i]+=coeffs[i]*q0; out[i+1]+=coeffs[i]*q1; out[i+2]+=coeffs[i]; } return out }
    for(const f of facts){ if(f.kind==='linear'){ for(let i=0;i<(f.multiplicity||1);i++) asc=mulLin(asc,f.r); } else { for(let i=0;i<(f.pairs||1);i++) asc=mulQuad(asc,f.a,Math.abs(f.b)); } }
    return ascToDesc(asc)
  }
  const monicNum = monicFrom(fNumAgg)
  const monicDen = monicFrom(fDenAgg)
  const scaleNum = (Math.abs(monicNum[0])>1e-12) ? (N_desc[0] / monicNum[0]) : 1
  const scaleDen = (Math.abs(monicDen[0])>1e-12) ? (D_desc[0] / monicDen[0]) : 1
  const preFactorStr = { num: formatFactorList(fNumAgg, scaleNum), den: formatFactorList(fDenAgg, scaleDen) }

  // Cancel common linear real factors → holes
  const cancelCommon = (fNum:any[], fDen:any[]) => {
    const tol=1e-8; const holes:any[]=[]
    const num = fNum.map(x=>({...x})); const den = fDen.map(x=>({...x}))
    for (const fn of num){ if(fn.kind!=='linear') continue; for (const fd of den){ if(fd.kind!=='linear') continue; if(Math.abs(fn.r-fd.r)<=tol){ const m=Math.min(fn.multiplicity||1, fd.multiplicity||1); if(m>0){ fn.multiplicity -= m; fd.multiplicity -= m; holes.push({ x: fn.r, count: m }); } } } }
    const clean = (arr:any[])=> arr.filter(f=> (f.kind==='linear'? (f.multiplicity||0)>0 : (f.pairs||0)>0))
    return { num: clean(num), den: clean(den), holes }
  }
  const { num: fNumS, den: fDenS, holes } = cancelCommon(fNumAgg, fDenAgg)

  // Simplified polynomials by dividing out holes
  let N_s_desc = N_desc.slice(); let D_s_desc = D_desc.slice()
  for (const h of holes){ for (let k=0;k<(h.count||1);k++){ N_s_desc = divideByLinearDesc(N_s_desc, h.x).quotient; D_s_desc = divideByLinearDesc(D_s_desc, h.x).quotient } }

  const byX = new Map<number, number>()
  const tol=1e-9
  for (const h of holes){ const key = Math.round(h.x / tol) * tol; if (!byX.has(key)) byX.set(key, h.x) }
  const holesEval = Array.from(byX.values()).map(x0 => ({ x: x0, y: evaluateDesc(N_s_desc, x0) / evaluateDesc(D_s_desc, x0) }))

  const poles = fDenS.filter((f:any)=>f.kind==='linear').map((f:any)=>f.r).sort((a:number,b:number)=>a-b)
  const rawZeros = fNumS.filter((f:any)=>f.kind==='linear').map((f:any)=>f.r).sort((a:number,b:number)=>a-b)
  const zeros = rawZeros.filter(z => !holesEval.some(h => Math.abs(h.x - z) <= 1e-9))

  const div = longDivideDesc(N_s_desc, D_s_desc)
  const Q_desc = sanitizeDesc(div.quotient); const R_desc = sanitizeDesc(div.remainder)
  const degQ = Q_desc.length-1
  let asymType: 'none'|'horizontal'|'slant'|'polynomial' = 'none'
  if (degQ === 0) asymType = 'horizontal'; else if (degQ === 1) asymType = 'slant'; else if (degQ > 1) asymType = 'polynomial'
  const domain = Array.from(new Set([ ...poles, ...holes.map(h=>h.x) ])).sort((a,b)=>a-b)

  return {
    input: { N_desc, D_desc },
    degrees: { numerator: numDeg, denominator: denDeg },
    pre: { factorsNum: fNum, factorsDen: fDen, factorText: preFactorStr },
    simplified: { N_desc: N_s_desc, D_desc: D_s_desc },
    zeros, poles, holes: holesEval, domain,
    division: { Q_desc, R_desc },
    asymptote: { type: asymType, Q_desc },
    factoring: {
      numerator: { method: attemptNumLLL ? 'lll' : 'numeric', recognized: (fNumAgg||[]).length },
      denominator: { method: attemptDenLLL ? 'lll' : 'numeric', recognized: (fDenAgg||[]).length }
    },
    formatting: {}
  }
}

