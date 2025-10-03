import React, { useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '@shared/preferences/PreferencesProvider'
import { useSceneManager } from '@shared/scene/SceneManager'
import { KaTeX } from '@shared/ui/KaTeX'
import { texFromDesc, plainToTeX } from '@shared/math/tex'
import { useEngineReady } from '@engine/host/useEngine'
import { EngineHost, EngineHostRef } from '@engine/host/EngineHost'

export function PolynomialView() {
  const ready = useEngineReady()
  const prefs = usePreferences()
  const scene = useSceneManager()
  const hostRef = useRef<EngineHostRef | null>(null)
  const [coeffsText, setCoeffsText] = useState<string>('1, -6, 11, -6')
  const [error, setError] = useState<string>('')
  const [polyVersion, setPolyVersion] = useState(0)

  const displayOpts = useMemo(() => ({ showAxes: prefs.showAxes, showGrid: prefs.showGrid, showCrosshair: prefs.showCrosshair }), [prefs.showAxes, prefs.showGrid, prefs.showCrosshair])

  function parseCoeffs(text: string) {
    if (!text.trim()) throw new Error('Enter coefficients')
    const parts = text.split(/[ ,\n\t]+/).filter(Boolean)
    const nums = parts.map(p => { const v = Number(p); if (!Number.isFinite(v)) throw new Error(`Invalid number: ${p}`); return v })
    while (nums.length>1 && Math.abs(nums[0])<1e-12) nums.shift()
    if (!nums.length) throw new Error('No coefficients')
    return nums
  }

  function applyCoefficients(desc: number[]) {
    // Use engine helpers similar to app to rebuild clusters from coefficients via existing UI pipeline (numeric fallback)
    try {
      const descArr = desc
      const asc = descArr.slice().reverse()
      const roots = (window as any).PolynomialMath?.findAllRoots ? (window as any).PolynomialMath.findAllRoots(asc) : []
      let clusters: any[] = []
      if ((window as any).viz && typeof (window as any).viz._clustersFromRoots === 'function') {
        clusters = (window as any).viz._clustersFromRoots(roots)
      } else {
        clusters = rootsToClustersStrict(roots)
      }
      const handles = hostRef.current?.getHandles()
      const registry = handles?.registry as ClusterRegistry | undefined
      const controller = handles?.controller as GestureController | undefined
      if (!registry || !controller) return
      controller.beginUndoOperation?.();
      registry.beginBatch('apply')
      try {
        registry.clear()
        for (const c of clusters) {
          if (c.type === 'real') registry.addCluster(new RealCluster(null, c.x, c.multiplicity || 1))
          else if (c.type === 'conjugate') registry.addCluster(new ConjugatePairCluster(null, c.real, Math.abs(c.imag), c.pairs || 1))
        }
      } finally {
        registry.endBatch('apply'); controller.commitUndoOperation?.()
      }
    } catch (e) { /* ignore */ }
  }

  function rootsToClustersStrict(roots: any[]) {
    const tolIm = 1e-10, tolRe = 1e-10
    const rc: any[] = [], pos: any[] = [], neg: any[] = []
    (roots||[]).forEach(r => {
      const re = Number((r as any).re ?? (r as any).real ?? 0)
      const im = Number((r as any).im ?? (r as any).imag ?? 0)
      if (!Number.isFinite(re) || !Number.isFinite(im)) return
      if (Math.abs(im) <= tolIm) rc.push({ x: re })
      else if (im>0) pos.push({ re, im })
      else neg.push({ re, im })
    })
    const rcBuckets: any[] = []
    rc.forEach(r=>{ let b=null; for (const bk of rcBuckets){ if (Math.abs(bk.x-r.x)<=tolRe){b=bk;break;} } if(!b) rcBuckets.push({x:r.x,m:1}); else b.m++; })
    pos.sort((a,b)=>a.re-b.re); neg.sort((a,b)=>a.re-b.re)
    const usedNeg=new Array(neg.length).fill(false); const cpcs:any[]=[]
    pos.forEach(p=>{ let j=-1, best=Infinity; for (let k=0;k<neg.length;k++) if(!usedNeg[k]){ const n=neg[k]; const d=(p.re-n.re)**2+(p.im+n.im)**2; if(d<best){best=d;j=k;} } if(j>=0){ usedNeg[j]=true; const n=neg[j]; const a=(p.re+n.re)/2, b=(Math.abs(p.im)+Math.abs(n.im))/2; cpcs.push({type:'conjugate', real:a, imag:b, pairs:1}); } else { cpcs.push({type:'conjugate', real:p.re, imag:Math.abs(p.im), pairs:1}); } })
    for (let k=0;k<neg.length;k++) if(!usedNeg[k]){ const n=neg[k]; cpcs.push({type:'conjugate', real:n.re, imag:Math.abs(n.im), pairs:1}); }
    const out = rcBuckets.map(bk=>({ type:'real', x:bk.x, multiplicity:bk.m }))
      .concat(cpcs.sort((u,v)=>(u.real-v.real)||(u.imag-v.imag)))
    return out
  }

  // Re-subscribe to engine UI hooks to refresh algebra panels when polynomial or history changes
  useEffect(() => {
    const handles = hostRef.current?.getHandles()
    const viz = handles?.viz as any
    const reg = handles?.registry as any
    if (!viz || typeof viz.setUIHooks !== 'function') return
    try {
      viz.setUIHooks({
        onPolynomialChange: () => setPolyVersion(v => v + 1),
        onHistoryChange: () => setPolyVersion(v => v + 1)
      })
      // Also subscribe directly to registry changes to keep factored panels in sync
      let off: any = null
      if (reg && typeof reg.subscribe === 'function') {
        off = reg.subscribe(() => setPolyVersion(v => v + 1))
      }
      return () => { if (off) try { off() } catch {} }
    } catch {}
  }, [ready])

  const expanded = useMemo(() => {
    // Use engine formatting for asc coefficients
    try {
      const viz = hostRef.current?.getHandles().viz as any
      const coeffsAsc = viz?.poly?.coefficients || []
      return (window as any).FunctionViz?.uiFormatting?.fmtPoly(coeffsAsc) || ''
    } catch { return '' }
  }, [ready, polyVersion])

  const factoredQuadratic = useMemo(() => {
    try {
      const reg = hostRef.current?.getHandles().registry as ClusterRegistry | undefined
      if (!reg) return ''
      return (window as any).FunctionViz?.uiFormatting?.fmtFactorsFromRegistry(reg, { splitComplex:false }) || ''
    } catch { return '' }
  }, [ready, polyVersion])

  const factoredComplex = useMemo(() => {
    try {
      const reg = hostRef.current?.getHandles().registry as ClusterRegistry | undefined
      if (!reg) return ''
      return (window as any).FunctionViz?.uiFormatting?.fmtFactorsFromRegistry(reg, { splitComplex:true }) || ''
    } catch { return '' }
  }, [ready, polyVersion])

  if (!ready) {
    return <div className="panel">Loading engine…</div>
  }

  return (
    <div>
      <EngineHost
        ref={(r) => {
          hostRef.current = r
          // internal backrefs for app helpers
          if (r) {
            ;(r as any).__registry = (window as any).controller ? (window as any).controller.registry : (null)
            ;(r as any).__controller = (window as any).controller || null
            ;(r as any).__viz = (window as any).viz || null
          }
        }}
        preferences={prefs}
      />

      <div className="bottom">
        <div className="panel">
          <h3>Controls</h3>
          <div className="group">
            <button onClick={() => (window as any).viz?.handleUndo?.()}>Undo</button>
            <button onClick={() => (window as any).viz?.handleRedo?.()}>Redo</button>
            <button onClick={() => hostRef.current?.fit()}>Fit</button>
          </div>
          <div className="group">
            <label><input type="checkbox" checked={prefs.showAxes} onChange={e=>prefs.set({ showAxes: e.target.checked })}/> Axes</label>
            <label><input type="checkbox" checked={prefs.showGrid} onChange={e=>prefs.set({ showGrid: e.target.checked })}/> Grid</label>
            <label><input type="checkbox" checked={prefs.showCrosshair} onChange={e=>prefs.set({ showCrosshair: e.target.checked })}/> Crosshair</label>
          </div>
          <div className="group">
            <label>Zoom speed</label>
            <select value={String(prefs.zoomSensitivity)} onChange={e=>prefs.set({ zoomSensitivity: Number(e.target.value) })}>
              <option value="0.0008">Slow</option>
              <option value="0.0014">Normal</option>
              <option value="0.0022">Fast</option>
            </select>
            <label style={{marginLeft:10}}><input type="checkbox" checked={prefs.zoomInvert} onChange={e=>prefs.set({ zoomInvert: e.target.checked })}/> Invert scroll</label>
          </div>
          <div className="group">
            <button onClick={() => {
              const data = hostRef.current?.saveScene()
              if (!data) return
              const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
              const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'polynomial-scene.json'; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href)
            }}>Save</button>
            <button onClick={() => document.getElementById('polyFileLoad')?.dispatchEvent(new MouseEvent('click'))}>Load</button>
            <input id="polyFileLoad" type="file" accept="application/json" style={{ display: 'none' }} onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; try { const t = await f.text(); const data = JSON.parse(t); hostRef.current?.loadScene(data) } finally { (e.target as HTMLInputElement).value = '' }
            }} />
          </div>
          <div className="group">
            <h4>Apply Coefficients (descending)</h4>
            <textarea rows={3} style={{ width:'100%' }} value={coeffsText} onChange={e=>setCoeffsText(e.target.value)} />
            <div>
              <button onClick={() => { setError(''); try { const desc = parseCoeffs(coeffsText); applyCoefficients(desc) } catch (err:any) { setError(err?.message || String(err)) } }}>Apply</button>
            </div>
            {error ? <div style={{ color:'#F44336' }}>{error}</div> : null}
          </div>
          <div className="group">
            <h4>Examples</h4>
            <button onClick={() => setCoeffsText('1, -6, 11, -6')}>Cubic (1,2,3)</button>
            <button onClick={() => setCoeffsText('1, 0, -5, 0, 4')}>Quartic symmetric</button>
            <button onClick={() => setCoeffsText('1, -9, 29, -39, 18')}> (x-3)^2(x-1)(x-2)</button>
          </div>
        </div>
        <div className="panel">
          <h3>Polynomial</h3>
          <div className="group">
            <h4>Expanded</h4>
            <div className="formula">
              {
                (() => {
                  try {
                    const coeffsAsc = hostRef.current?.getHandles().viz?.poly?.coefficients || []
                    const desc = (coeffsAsc as number[]).slice().reverse()
                    return <KaTeX expr={`p(x) = ${texFromDesc(desc)}`} fallback={expanded} />
                  } catch { return <div>{expanded}</div> }
                })()
              }
            </div>
          </div>
          <div className="group">
            <h4>Factored (irreducible quadratics)</h4>
            <div className="formula"><KaTeX expr={plainToTeX(factoredQuadratic)} fallback={factoredQuadratic} /></div>
            <h4>Factored (complex linear factors)</h4>
            <div className="formula"><KaTeX expr={plainToTeX(factoredComplex)} fallback={factoredComplex} /></div>
          </div>
        </div>
      </div>
    </div>
  )
}
