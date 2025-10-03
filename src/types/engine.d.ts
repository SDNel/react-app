// Ambient declarations for engine globals loaded via <script> tags

declare class RealCluster {
  constructor(id: string | null, x: number, multiplicity: number)
  id: string
  type: 'real'
  x: number
  multiplicity: number
}

declare class ConjugatePairCluster {
  constructor(id: string | null, real: number, imag: number, pairs: number)
  id: string
  type: 'conjugate'
  real: number
  imag: number
  pairs: number
}

declare class ClusterRegistry {
  clusters: Map<string, any>
  nextId: number
  addCluster(c: any): any
  removeCluster(id: string): boolean
  clear(): void
  getCluster(id: string): any
  getTotalDegree(): number
  beginBatch(origin?: string): void
  endBatch(origin?: string): void
  emitChange(payload?: any): void
  createSnapshot(): any
}

declare class ClusterOperations {
  constructor(registry: ClusterRegistry, pixelScale?: number)
  setPixelScale(scale: number): void
  canonicalizeBeforeDrag?(scale?: number): string[]
}

declare class GestureController {
  constructor(registry: ClusterRegistry, ops: ClusterOperations)
  setPixelScale(scale: number): void
  setPixelScaleFor(pane: 'complex' | 'real', scale: number): void
  getPixelScale(pane: 'complex' | 'real'): number
  setViewportOffset(x: number, y: number): void
  setViewportOffsetFor(pane: 'complex' | 'real', x: number, y: number): void
  getViewportOffset(pane: 'complex' | 'real'): { x: number, y: number }
  autoFit(paddingPx?: number, canvasSize?: { width: number, height: number }): void
  screenToWorld(x: number, y: number): {x:number,y:number}
  worldToScreen(x: number, y: number): {x:number,y:number}
  screenToWorldReal(x: number, y: number): {x:number,y:number}
  worldToScreenReal(x: number, y: number): {x:number,y:number}
  hasUndo?(): boolean
  hasRedo?(): boolean
}

declare namespace FunctionViz {
  class VisualizationEngine {
    constructor(
      complexCanvas: HTMLCanvasElement,
      realCanvas: HTMLCanvasElement,
      controller: GestureController,
      registry: ClusterRegistry,
      opts?: any
    )
    setUIHooks(hooks: any): void
    setDisplayOptions(opts: any): void
    handleUndo(): void
    handleRedo(): void
    poly?: { coefficients: number[] }
    real?: any
    complex?: any
    preview?: any
  }
  const uiFormatting: {
    fmtPoly(coeffsAsc: number[]): string
    fmtFactorsFromRegistry(registry: ClusterRegistry, opts?: { splitComplex?: boolean }): string
  }
  const factorization: {
    factorizeFromClusters(registry: ClusterRegistry, opts?: any): { coefficients: number[] }
  }
}

declare const RationalAnalyzer: {
  analyzeRational: (N_desc: number[], D_desc: number[]) => any
  descToAsc: (d: number[]) => number[]
}

declare const RationalRenderer: {
  createViewport: (canvas: HTMLCanvasElement) => any
  drawRational: (canvas: HTMLCanvasElement, analysis: any, viewport: any) => void
  computeFit: (analysis: any) => { xMin: number, xMax: number, yMin: number, yMax: number }
}

declare const RationalTeX: {
  texFromDesc: (desc: number[]) => string
  plainToTeX: (s: string) => string
  renderTeX: (el: HTMLElement, expr: string) => boolean
}

declare const katex: any

