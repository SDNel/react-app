type Viewport = {
  xMin:number; xMax:number; yMin:number; yMax:number;
  set: (xmin:number,xmax:number,ymin:number,ymax:number)=>void
  width: ()=>number
  height: ()=>number
  worldToScreen: (x:number,y:number)=>{x:number,y:number}
  screenToWorld: (px:number,py:number)=>{x:number,y:number}
}

function setupCanvas(canvas: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio||1; const rect=canvas.getBoundingClientRect()
  if (canvas.width !== Math.round(rect.width*dpr) || canvas.height !== Math.round(rect.height*dpr)) {
    canvas.width = Math.round(rect.width*dpr); canvas.height=Math.round(rect.height*dpr)
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr,0,0,dpr,0,0)
  return ctx
}

function niceStep(worldPer80px:number){
  const p=Math.pow(10, Math.floor(Math.log10(worldPer80px)))
  const c=[1,2,5].map(m=>m*p); let b=c[0], bd=Math.abs(c[0]-worldPer80px)
  for(const v of c){ const d=Math.abs(v-worldPer80px); if(d<bd){ b=v; bd=d; } }
  const n=10*p; if (Math.abs(n-worldPer80px)<bd) b=n; return b
}

function evalAsc(coeffs:number[],x:number){ let y=0; for(let i=coeffs.length-1;i>=0;i--) y=y*x+coeffs[i]; return y }

export function createViewport(canvas: HTMLCanvasElement): Viewport {
  return {
    xMin:-8, xMax:8, yMin:-10, yMax:10,
    set(xmin,xmax,ymin,ymax){ this.xMin=xmin; this.xMax=xmax; this.yMin=ymin; this.yMax=ymax },
    width(){ return canvas.getBoundingClientRect().width },
    height(){ return canvas.getBoundingClientRect().height },
    worldToScreen(x,y){ const r=canvas.getBoundingClientRect(); const sx=(x-this.xMin)/(this.xMax-this.xMin)*r.width; const sy=r.height-(y-this.yMin)/(this.yMax-this.yMin)*r.height; return {x:sx,y:sy} },
    screenToWorld(px,py){ const r=canvas.getBoundingClientRect(); const x=this.xMin+(px/r.width)*(this.xMax-this.xMin); const y=this.yMin+(1-py/r.height)*(this.yMax-this.yMin); return {x,y} }
  }
}

export function drawRational(canvas: HTMLCanvasElement, analysis:any, vp:Viewport){
  const ctx = setupCanvas(canvas); const rect = canvas.getBoundingClientRect()
  ctx.clearRect(0,0,rect.width,rect.height)

  // grid + axes
  const stepX = niceStep(80*((vp.xMax-vp.xMin)/rect.width))
  const stepY = niceStep(80*((vp.yMax-vp.yMin)/rect.height))
  ctx.save()
  ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=1
  let x0=Math.floor(vp.xMin/stepX)*stepX; for(let x=x0;x<=vp.xMax;x+=stepX){ const p=vp.worldToScreen(x,0); ctx.beginPath(); ctx.moveTo(Math.round(p.x)+0.5,0); ctx.lineTo(Math.round(p.x)+0.5,rect.height); ctx.stroke() }
  let y0=Math.floor(vp.yMin/stepY)*stepY; for(let y=y0;y<=vp.yMax;y+=stepY){ const p=vp.worldToScreen(0,y); ctx.beginPath(); ctx.moveTo(0, Math.round(p.y)+0.5); ctx.lineTo(rect.width, Math.round(p.y)+0.5); ctx.stroke() }
  ctx.strokeStyle='rgba(255,255,255,0.28)'
  const ax=vp.worldToScreen(0,0); ctx.beginPath(); ctx.moveTo(0,Math.round(ax.y)+0.5); ctx.lineTo(rect.width,Math.round(ax.y)+0.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(Math.round(ax.x)+0.5,0); ctx.lineTo(Math.round(ax.x)+0.5,rect.height); ctx.stroke();
  ctx.restore()

  // Vertical asymptotes
  ctx.save(); ctx.strokeStyle='#e74c3c'; ctx.lineWidth=1
  const strokeDashed=(cb:Function)=>{ ctx.save(); ctx.setLineDash([6,6]); cb(); ctx.restore() }
  for (const x of analysis.poles||[]){ strokeDashed(()=>{ const a=vp.worldToScreen(x, vp.yMin), b=vp.worldToScreen(x, vp.yMax); ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke() }) }
  ctx.restore()

  // Polynomial asymptote
  if (analysis.asymptote && analysis.asymptote.type !== 'none'){
    const ascQ = descToAsc(analysis.asymptote.Q_desc)
    const n=200; const dx=(vp.xMax-vp.xMin)/n; ctx.save(); ctx.strokeStyle='#e57373'; ctx.lineWidth=1.5; ctx.setLineDash([6,6]); ctx.beginPath()
    for (let i=0;i<=n;i++){ const x=vp.xMin+i*dx; const y=evalAsc(ascQ,x); const s=vp.worldToScreen(x,y); if (i===0) ctx.moveTo(s.x,s.y); else ctx.lineTo(s.x,s.y) }
    ctx.stroke(); ctx.restore()
  }

  // Rational curve
  const pts = sampleRational(analysis.simplified.N_desc, analysis.simplified.D_desc, vp, analysis.poles, analysis.holes)
  ctx.save(); ctx.strokeStyle='#64B5F6'; ctx.lineWidth=2; ctx.beginPath(); let started=false
  for(const p of pts){ if (p.x===null){ started=false; continue } const s=vp.worldToScreen(p.x,p.y); if(!started){ ctx.moveTo(s.x,s.y); started=true } else { ctx.lineTo(s.x,s.y) } }
  ctx.stroke(); ctx.restore()

  // Holes
  ctx.save(); ctx.strokeStyle='#3498db'; ctx.lineWidth=2
  for(const h of analysis.holes||[]){ const s=vp.worldToScreen(h.x,h.y); ctx.beginPath(); ctx.arc(s.x,s.y,5,0,Math.PI*2); ctx.stroke() }
  ctx.restore()

  // Zeros
  ctx.save(); ctx.fillStyle='#2196F3'
  for(const r of analysis.zeros||[]){ const s=vp.worldToScreen(r,0); ctx.beginPath(); ctx.arc(s.x,s.y,3,0,Math.PI*2); ctx.fill() }
  ctx.restore()
}

export function computeFit(analysis:any){
  const xs:number[] = []
  xs.push(-4,4)
  ;(analysis.zeros||[]).forEach((z:number)=>xs.push(z))
  ;(analysis.poles||[]).forEach((p:number)=>xs.push(p))
  ;(analysis.holes||[]).forEach((h:any)=>xs.push(h.x))
  xs.sort((a,b)=>a-b)
  let min = xs.length? xs[0] : -8, max = xs.length? xs[xs.length-1] : 8; if (min===max){ min-=5; max+=5 }
  const span = max-min; min -= 0.2*span; max += 0.2*span
  const vpTmp = { xMin:min, xMax:max, yMin:-10, yMax:10, width:()=>800, height:()=>600, worldToScreen:()=>({x:0,y:0}) } as any
  const pts = sampleRational(analysis.simplified.N_desc, analysis.simplified.D_desc, vpTmp, analysis.poles, analysis.holes)
  const ys = pts.filter((p:any)=>p.x!==null && isFinite(p.y)).map((p:any)=>p.y).sort((a:number,b:number)=>a-b)
  let yMin=-10, yMax=10
  if (ys.length){ const lo = ys[Math.floor(ys.length*0.05)]; const hi = ys[Math.floor(ys.length*0.95)]; const spanY = hi-lo || 20; yMin = lo - 0.2*spanY; yMax = hi + 0.2*spanY }
  return { xMin:min, xMax:max, yMin, yMax }
}

function sampleRational(N_desc:number[], D_desc:number[], vp:Viewport, poles:number[], holes:any[]){
  const ascN = descToAsc(N_desc)
  const ascD = descToAsc(D_desc)
  const rect = { w: vp.width(), h: vp.height() }
  const baseN = Math.min(600, Math.round(rect.w/2))
  const xMin = vp.xMin, xMax = vp.xMax; const baseDx=(xMax-xMin)/baseN
  const pts:any[]=[]; const YCLIP=1e6
  const pxWorld = (vp.xMax - vp.xMin) / Math.max(1, rect.w)
  const band = 3 * pxWorld

  const xs = new Set<number>()
  for (let i=0;i<=baseN;i++) xs.add(xMin + i*baseDx)
  const addBoundary = (x0:number)=>{ const left = x0 - band * 1.02, right = x0 + band * 1.02; if (left > xMin && left < xMax) xs.add(left); if (right > xMin && right < xMax) xs.add(right) }
  ;(poles||[]).forEach(addBoundary)
  ;(holes||[]).map((h:any)=>h.x).forEach(addBoundary)
  const xList = Array.from(xs).sort((a,b)=>a-b)
  const safeEval = (x:number)=>{ const den = evalAsc(ascD,x); if (Math.abs(den) < 1e-12) return { skip:true }; const y = evalAsc(ascN,x)/den; if (!isFinite(y) || Math.abs(y)>YCLIP) return { skip:true }; return { x, y } }
  const isNearBreak = (x:number)=> (Array.isArray(poles) && poles.some(p => Math.abs(x-p) < band)) || (Array.isArray(holes) && holes.some((h:any) => Math.abs(x-h.x) < band))
  let prev:any=null
  for (let i=0;i<xList.length;i++){
    const x = xList[i]
    if (isNearBreak(x)) { pts.push({x:null,y:null}); prev=null; continue }
    const r = safeEval(x)
    if ((r as any).skip){ pts.push({x:null,y:null}); prev=null; continue }
    if (prev){ const midx = (prev.x + (r as any).x)/2; if (!isNearBreak(midx)){ const m = safeEval(midx) as any; if (!m.skip){ const A=vp.worldToScreen(prev.x,prev.y), B=vp.worldToScreen((r as any).x,(r as any).y), M=vp.worldToScreen(m.x,m.y); const dist=(p:any,a:any,b:any)=>{ const A=p.x-a.x,B=p.y-a.y,C=b.x-a.x,D=b.y-a.y; const dot=A*C+B*D, len=C*C+D*D; if(!len) return Math.hypot(A,B); let t=dot/len; t=Math.max(0,Math.min(1,t)); const xx=a.x+t*C, yy=a.y+t*D; return Math.hypot(p.x-xx,p.y-yy) }; if (dist(M,A,B) > 0.8) { pts.push({x:m.x,y:m.y}) } } } }
    pts.push({x:(r as any).x,y:(r as any).y}); prev=r
  }
  return pts
}

function descToAsc(desc:number[]){ return desc.slice().reverse() }

