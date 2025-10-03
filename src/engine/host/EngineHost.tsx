import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react'

export type EngineHostRef = {
  fit: () => void
  setDisplayOptions: (opts: any) => void
  setPixelScaleFor: (pane: 'complex'|'real', scale: number) => void
  getViewportOffset: (pane: 'complex'|'real') => { x: number, y: number }
  saveScene: () => any
  loadScene: (scene: any) => void
  getHandles: () => { registry: ClusterRegistry | null, controller: GestureController | null, viz: FunctionViz.VisualizationEngine | null }
}

type Props = {
  className?: string
  onReady?: () => void
  preferences: {
    showAxes: boolean
    showGrid: boolean
    showCrosshair: boolean
    zoomSensitivity: number
    zoomInvert: boolean
  }
}

function EngineHostImpl(props: Props, ref: React.ForwardedRef<EngineHostRef>) {
  const complexRef = useRef<HTMLCanvasElement | null>(null)
  const realRef = useRef<HTMLCanvasElement | null>(null)
  const registryRef = useRef<ClusterRegistry | null>(null)
  const controllerRef = useRef<GestureController | null>(null)
  const vizRef = useRef<FunctionViz.VisualizationEngine | null>(null)

  const ro = useMemo(() => {
    const RO = (window as any).ResizeObserver
    if (!RO) return null as any
    return new RO((entries: any[]) => {
      const viz = vizRef.current as any
      const dpr = window.devicePixelRatio || 1
      for (const e of entries) {
        const canvas = e.target as HTMLCanvasElement
        const rect = canvas.getBoundingClientRect()
        const w = Math.max(1, Math.round(rect.width * dpr))
        const h = Math.max(1, Math.round(rect.height * dpr))
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w; canvas.height = h
          try { (viz?.complex?.ctx || viz?.real?.ctx)?.setTransform(dpr,0,0,dpr,0,0) } catch {}
        }
      }
    })
  }, [])

  useEffect(() => {
    const complex = complexRef.current!
    const real = realRef.current!
    if (!complex || !real) return

    // Ensure non-zero CSS size before measuring
    if (complex.getBoundingClientRect().height === 0) complex.style.height = '420px'
    if (real.getBoundingClientRect().height === 0) real.style.height = '420px'

    const RegistryCtor = (globalThis as any).ClusterRegistry
    const OpsCtor = (globalThis as any).ClusterOperations
    const ControllerCtor = (globalThis as any).GestureController
    const RealClusterCtor = (globalThis as any).RealCluster
    const ConjugatePairClusterCtor = (globalThis as any).ConjugatePairCluster

    if (!RegistryCtor || !OpsCtor || !ControllerCtor || !RealClusterCtor || !ConjugatePairClusterCtor) {
      console.error('Engine globals missing:', {
        RegistryCtor: !!RegistryCtor,
        OpsCtor: !!OpsCtor,
        ControllerCtor: !!ControllerCtor,
        RealClusterCtor: !!RealClusterCtor,
        ConjugatePairClusterCtor: !!ConjugatePairClusterCtor,
      })
      return
    }

    const registry = new RegistryCtor()
    const ops = new OpsCtor(registry)
    const controller = new ControllerCtor(registry, ops)
    controller.setPixelScale(50)
    controller.setViewportOffset(400, 300)
    const viz = new FunctionViz.VisualizationEngine(complex, real, controller, registry, { performanceBudget: 100, debugViewports: false, graphLockedMode: 'a' })
    viz.setDisplayOptions({
      showAxes: props.preferences.showAxes,
      showGrid: props.preferences.showGrid,
      showCrosshair: props.preferences.showCrosshair,
      showCursorReadout: true
    })

    registryRef.current = registry
    controllerRef.current = controller
    vizRef.current = viz
    // Expose globals for parity reuse (UI helpers rely on these)
    ;(window as any).viz = viz
    ;(window as any).controller = controller

    // Initial sample scene
    registry.addCluster(new RealClusterCtor(null, -2, 1))
    registry.addCluster(new RealClusterCtor(null, 2, 1))
    registry.addCluster(new ConjugatePairClusterCtor(null, 0, 1.5, 1))

    // Observe size
    try { ro?.observe(complex); ro?.observe(real) } catch {}

    // Zoom + Pan handlers (normalized)
    const attachZoom = (canvas: HTMLCanvasElement, pane: 'complex' | 'real') => {
      const ctrl = controller
      const wheel = (e: WheelEvent) => {
        e.preventDefault()
        const rect = canvas.getBoundingClientRect()
        let delta = e.deltaY
        if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16
        else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= rect.height
        if (props.preferences.zoomInvert) delta = -delta
        const mx = e.clientX - rect.left, my = e.clientY - rect.top
        const anchor = pane === 'real' ? ctrl.screenToWorldReal(mx,my) : ctrl.screenToWorld(mx,my)
        const zoom = Math.exp(-delta * props.preferences.zoomSensitivity)
        const ps = ctrl.getPixelScale(pane)
        ctrl.setPixelScaleFor(pane, ps * zoom)
        const after = pane === 'real' ? ctrl.screenToWorldReal(mx,my) : ctrl.screenToWorld(mx,my)
        const dx = after.x - anchor.x, dy = after.y - anchor.y
        const vo = ctrl.getViewportOffset(pane)
        ctrl.setViewportOffsetFor(pane, vo.x + dx*ctrl.getPixelScale(pane), vo.y - dy*ctrl.getPixelScale(pane))
      }
      canvas.addEventListener('wheel', wheel, { passive: false })

      let space = false, panning = false
      let panStart = { x:0, y:0 }
      let vpStart = { x:0, y:0 }
      const keydown = (e: KeyboardEvent) => { if (e.code === 'Space') { space = true; e.preventDefault() } }
      const keyup = (e: KeyboardEvent) => { if (e.code === 'Space') { space = false; panning = false } }
      const mousedown = (e: MouseEvent) => { if (!space) return; panning = true; panStart = { x:e.clientX, y:e.clientY }; const vo = ctrl.getViewportOffset(pane); vpStart = { x: vo.x, y: vo.y }; e.preventDefault() }
      const mousemove = (e: MouseEvent) => { if (!panning) return; const dx=e.clientX-panStart.x, dy=e.clientY-panStart.y; ctrl.setViewportOffsetFor(pane, vpStart.x+dx, vpStart.y+dy) }
      const mouseup = () => { panning=false }
      window.addEventListener('keydown', keydown)
      window.addEventListener('keyup', keyup)
      canvas.addEventListener('mousedown', mousedown)
      window.addEventListener('mousemove', mousemove)
      window.addEventListener('mouseup', mouseup)

      return () => {
        canvas.removeEventListener('wheel', wheel as any)
        window.removeEventListener('keydown', keydown)
        window.removeEventListener('keyup', keyup)
        canvas.removeEventListener('mousedown', mousedown)
        window.removeEventListener('mousemove', mousemove)
        window.removeEventListener('mouseup', mouseup)
      }
    }

    const detachComplex = attachZoom(complex, 'complex')
    const detachReal = attachZoom(real, 'real')

    props.onReady?.()

    return () => {
      try { detachComplex() } catch {}
      try { detachReal() } catch {}
      try { ro?.unobserve(complex); ro?.unobserve(real) } catch {}
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update display options when preferences change
  useEffect(() => {
    vizRef.current?.setDisplayOptions({
      showAxes: props.preferences.showAxes,
      showGrid: props.preferences.showGrid,
      showCrosshair: props.preferences.showCrosshair,
      showCursorReadout: true
    })
  }, [props.preferences.showAxes, props.preferences.showGrid, props.preferences.showCrosshair])

  useImperativeHandle(ref, (): EngineHostRef => ({
    fit() {
      const ctrl = controllerRef.current
      const canvas = complexRef.current
      if (!ctrl || !canvas) return
      const rect = canvas.getBoundingClientRect()
      try { ctrl.autoFit(40, { width: rect.width, height: rect.height }) } catch {}
    },
    setDisplayOptions(opts: any) {
      vizRef.current?.setDisplayOptions({ ...opts, showCursorReadout: true })
    },
    setPixelScaleFor(pane, scale) { controllerRef.current?.setPixelScaleFor(pane, scale) },
    getViewportOffset(pane) { return controllerRef.current?.getViewportOffset(pane) || { x:0, y:0 } },
    saveScene() {
      const reg = registryRef.current
      const ctrl = controllerRef.current
      if (!reg || !ctrl) return null
      return {
        version: 1,
        snapshot: reg.createSnapshot?.(),
        view: {
          complex: ctrl.getViewportOffset('complex'),
          real: ctrl.getViewportOffset('real'),
          cps: ctrl.getPixelScale('complex'),
          rps: ctrl.getPixelScale('real')
        }
      }
    },
    loadScene(scene: any) {
      const reg = registryRef.current
      const ctrl = controllerRef.current
      if (!reg || !ctrl || !scene) return
      // Restore clusters
      try {
        const items = scene.snapshot?.items || scene.snapshot || []
        reg.beginBatch('load')
        reg.clear()
        for (const item of items) {
          const obj = Array.isArray(item) ? item[1] : item
          if (!obj) continue
          if (obj.type === 'real') reg.addCluster(new RealClusterCtor(null, obj.x, obj.multiplicity || 1))
          else if (obj.type === 'conjugate') reg.addCluster(new ConjugatePairClusterCtor(null, obj.real, Math.abs(obj.imag), obj.pairs || 1))
        }
      } finally { reg.endBatch('load') }
      // Viewports
      if (scene.view) {
        if (typeof scene.view.cps === 'number') ctrl.setPixelScaleFor('complex', scene.view.cps)
        if (typeof scene.view.rps === 'number') ctrl.setPixelScaleFor('real', scene.view.rps)
        if (scene.view.complex) ctrl.setViewportOffsetFor('complex', scene.view.complex.x||0, scene.view.complex.y||0)
        if (scene.view.real) ctrl.setViewportOffsetFor('real', scene.view.real.x||0, scene.view.real.y||0)
      }
    },
    getHandles() {
      return { registry: registryRef.current, controller: controllerRef.current, viz: vizRef.current }
    }
  }))

  return (
    <div className={props.className}>
      <div className="content">
        <div className="pane">
          <div className="label">Complex Plane</div>
          <canvas ref={complexRef} />
        </div>
        <div className="pane">
          <div className="label">Real Graph</div>
          <canvas ref={realRef} />
        </div>
      </div>
    </div>
  )
}

export const EngineHost = React.forwardRef(EngineHostImpl)
