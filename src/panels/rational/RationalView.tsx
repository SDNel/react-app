import React, { useEffect, useMemo, useRef, useState } from 'react'
import { KaTeX } from '@shared/ui/KaTeX'
import { usePreferences } from '@shared/preferences/PreferencesProvider'
import { analyzeRational } from './analyzer/index'
import * as RR from './RationalRenderer'
import { texFromDesc, plainToTeX } from '@shared/math/tex'

export function RationalView() {
  const prefs = usePreferences()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [numText, setNumText] = useState<string>('1, 0, -4')
  const [denText, setDenText] = useState<string>('1, -1, -2')
  const [analysis, setAnalysis] = useState<any | null>(null)
  const [analyzeOnly, setAnalyzeOnly] = useState<boolean>(false)

  const viewportRef = useRef<any | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    if (!viewportRef.current) viewportRef.current = RR.createViewport(canvasRef.current)
    // Attach normalized wheel zoom anchored at cursor + Space-drag pan
    const canvas = canvasRef.current
    let spaceDown = false, panning = false
    let panStart = { x:0, y:0 }
    let vpStart: any = null
    const keydown = (e: KeyboardEvent) => { if (e.code === 'Space') { spaceDown = true; e.preventDefault() } }
    const keyup = (e: KeyboardEvent) => { if (e.code === 'Space') { spaceDown = false; panning = false } }
    const wheel = (e: WheelEvent) => {
      if (!analysis) return; e.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const mx = e.clientX - rect.left, my = e.clientY - rect.top
      const anchor = viewportRef.current.screenToWorld(mx, my)
      let delta = e.deltaY
      if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16
      else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= rect.height
      if (prefs.zoomInvert) delta = -delta
      const zoom = Math.exp(-delta * prefs.zoomSensitivity)
      const oldXSpan = viewportRef.current.xMax - viewportRef.current.xMin
      const oldYSpan = viewportRef.current.yMax - viewportRef.current.yMin
      const newXSpan = oldXSpan * zoom
      const newYSpan = oldYSpan * zoom
      viewportRef.current.xMin = anchor.x - (anchor.x - viewportRef.current.xMin) * (newXSpan/oldXSpan)
      viewportRef.current.xMax = viewportRef.current.xMin + newXSpan
      viewportRef.current.yMin = anchor.y - (anchor.y - viewportRef.current.yMin) * (newYSpan/oldYSpan)
      viewportRef.current.yMax = viewportRef.current.yMin + newYSpan
      if (analysis) RR.drawRational(canvas, analysis, viewportRef.current)
    }
    const mousedown = (e: MouseEvent) => { if (!spaceDown) return; panning = true; panStart = { x:e.clientX, y:e.clientY }; vpStart = { xMin:viewportRef.current.xMin, xMax:viewportRef.current.xMax, yMin:viewportRef.current.yMin, yMax:viewportRef.current.yMax } }
    const mousemove = (e: MouseEvent) => {
      if (!panning || !vpStart) return
      const rect = canvas.getBoundingClientRect()
      const dx = e.clientX - panStart.x; const dy = e.clientY - panStart.y
      const wpx = (vpStart.xMax - vpStart.xMin) / rect.width; const wpy = (vpStart.yMax - vpStart.yMin) / rect.height
      viewportRef.current.xMin = vpStart.xMin - dx * wpx; viewportRef.current.xMax = vpStart.xMax - dx * wpx
      viewportRef.current.yMin = vpStart.yMin + dy * wpy; viewportRef.current.yMax = vpStart.yMax + dy * wpy
      if (analysis) RR.drawRational(canvas, analysis, viewportRef.current)
    }
    const mouseup = () => { panning = false }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    canvas.addEventListener('wheel', wheel, { passive:false })
    canvas.addEventListener('mousedown', mousedown)
    window.addEventListener('mousemove', mousemove)
    window.addEventListener('mouseup', mouseup)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      canvas.removeEventListener('wheel', wheel as any)
      canvas.removeEventListener('mousedown', mousedown)
      window.removeEventListener('mousemove', mousemove)
      window.removeEventListener('mouseup', mouseup)
    }
  }, [])

  function parseDesc(text: string) {
    if (!text || !text.trim()) throw new Error('Enter coefficients')
    const parts = text.split(/[ ,\n\t]+/).filter(Boolean)
    const nums = parts.map(p => { const v=Number(p); if(!Number.isFinite(v)) throw new Error(`Invalid number: ${p}`); return v; })
    while (nums.length>1 && Math.abs(nums[0])<1e-12) nums.shift()
    return nums
  }

  function runAnalyze({ draw=false, fit=false }: { draw?: boolean, fit?: boolean } = {}) {
    const num = parseDesc(numText)
    const den = parseDesc(denText)
    const a = analyzeRational(num, den)
    setAnalysis(a)
    if (fit && a && viewportRef.current) {
      const fr = RR.computeFit(a)
      viewportRef.current.set(fr.xMin, fr.xMax, fr.yMin, fr.yMax)
    }
    if (draw && a && !analyzeOnly && canvasRef.current) {
      RR.drawRational(canvasRef.current, a, viewportRef.current)
    }
  }

  const degreesText = useMemo(() => {
    if (!analysis) return ''
    return `deg N = ${analysis.degrees.numerator}, deg D = ${analysis.degrees.denominator}`
  }, [analysis])

  const givenTex = useMemo(() => {
    if (!analysis) return ''
    const N = texFromDesc(analysis.input.N_desc)
    const D = texFromDesc(analysis.input.D_desc)
    return `f(x) = \\dfrac{${N}}{${D}}`
  }, [analysis])

  const factoredTex = useMemo(() => {
    if (!analysis) return { num:'', den:'' }
    const num = (analysis.factoring?.numerator?.recognized || 0) > 0
      ? plainToTeX(analysis.pre.factorText.num)
      : texFromDesc(analysis.input.N_desc)
    const den = (analysis.factoring?.denominator?.recognized || 0) > 0
      ? plainToTeX(analysis.pre.factorText.den)
      : texFromDesc(analysis.input.D_desc)
    return { num, den }
  }, [analysis])

  const simplifiedTex = useMemo(() => {
    if (!analysis) return ''
    const Ns = texFromDesc(analysis.simplified.N_desc)
    const Ds = texFromDesc(analysis.simplified.D_desc)
    return `f(x) = \\dfrac{${Ns}}{${Ds}}`
  }, [analysis])

  const divisionTex = useMemo(() => {
    if (!analysis) return ''
    const Ns = texFromDesc(analysis.simplified.N_desc)
    const Ds = texFromDesc(analysis.simplified.D_desc)
    const Q = texFromDesc(analysis.division.Q_desc)
    const R = texFromDesc(analysis.division.R_desc)
    const isZero = (d:number[]) => !d || d.every(c => Math.abs(c) < 1e-12)
    if (analysis.simplified.D_desc.length === 1 && Math.abs(analysis.simplified.D_desc[0]-1)<1e-12) return `f(x) = ${Ns}`
    if (isZero(analysis.division.R_desc)) return `f(x) = \\dfrac{${Ns}}{${Ds}} = ${Q}`
    return `f(x) = \\dfrac{${Ns}}{${Ds}} = ${Q} + \\dfrac{${R}}{${Ds}}`
  }, [analysis])

  useEffect(() => {
    // Redraw on resize
    const onResize = () => { if (analysis && canvasRef.current) RR.drawRational(canvasRef.current, analysis, viewportRef.current) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [analysis])

  return (
    <div style={{ display:'grid', gridTemplateRows: 'minmax(320px, 60vh) auto' }}>
      <div style={{ position:'relative' }}>
        <div className="label">Rational Function Graph</div>
        <canvas ref={canvasRef} />
      </div>
      <div className="bottom">
        <div className="panel">
          <h3>Inputs</h3>
          <div className="group">
            <label>Numerator (descending)</label>
            <textarea rows={2} style={{ width:'100%' }} value={numText} onChange={e=>setNumText(e.target.value)} />
            <label>Denominator (descending)</label>
            <textarea rows={2} style={{ width:'100%' }} value={denText} onChange={e=>setDenText(e.target.value)} />
          </div>
          <div className="group">
            <button onClick={() => runAnalyze({ draw:true, fit:true })}>Analyze</button>
            <label><input type="checkbox" checked={analyzeOnly} onChange={e=>setAnalyzeOnly(e.target.checked)} /> Analyze only</label>
            <button onClick={() => analysis && RR.drawRational(canvasRef.current!, analysis, viewportRef.current)} disabled={!analysis || analyzeOnly}>Draw</button>
          </div>
          <div className="group">
            <button onClick={() => { if (!analysis) return; const r=RR.computeFit(analysis); viewportRef.current?.set(r.xMin,r.xMax,r.yMin,r.yMax); RR.drawRational(canvasRef.current!, analysis, viewportRef.current) }}>Smart Fit</button>
            <button onClick={() => { viewportRef.current?.set(-8,8,-10,10); if (analysis) RR.drawRational(canvasRef.current!, analysis, viewportRef.current) }}>Reset View</button>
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
              const data = { version:1, numerator: numText, denominator: denText, viewport: viewportRef.current ? { xMin:viewportRef.current.xMin, xMax:viewportRef.current.xMax, yMin:viewportRef.current.yMin, yMax:viewportRef.current.yMax } : null, analyzeOnly }
              const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' })
              const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='rational-scene.json'; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(a.href)
            }}>Save</button>
            <button onClick={() => document.getElementById('ratFileLoad')?.dispatchEvent(new MouseEvent('click'))}>Load</button>
            <input id="ratFileLoad" type="file" accept="application/json" style={{display:'none'}} onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0]; if(!f) return; try{ const t=await f.text(); const data=JSON.parse(t); if(data.numerator) setNumText(data.numerator); if(data.denominator) setDenText(data.denominator); if (data.viewport && viewportRef.current) viewportRef.current.set(data.viewport.xMin, data.viewport.xMax, data.viewport.yMin, data.viewport.yMax); setAnalyzeOnly(!!data.analyzeOnly); runAnalyze({ draw:true, fit:false }); } finally { (e.target as HTMLInputElement).value='' }
            }} />
          </div>
        </div>
        <div className="panel">
          <h3>Algebraic Panels</h3>
          <div className="group">Degrees: {degreesText}</div>
          <div className="group"><h4>Given</h4><div className="formula"><KaTeX expr={givenTex} fallback={''} /></div></div>
          <div className="group"><h4>Factored (pre-cancel)</h4><div className="formula"><KaTeX expr={`f(x) = \\dfrac{${factoredTex.num}}{${factoredTex.den}}`} fallback={''} /></div></div>
          <div className="group"><h4>Simplified</h4><div className="formula"><KaTeX expr={simplifiedTex} fallback={''} /></div></div>
          <div className="group"><h4>Division</h4><div className="formula"><KaTeX expr={divisionTex} fallback={''} /></div></div>
        </div>
      </div>
    </div>
  )
}
