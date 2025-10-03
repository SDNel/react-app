import React, { createContext, useContext, useMemo, useState } from 'react'

type Prefs = {
  showAxes: boolean
  showGrid: boolean
  showCrosshair: boolean
  katexEnabled: boolean
  zoomSensitivity: number
  zoomInvert: boolean
  set: (p: Partial<Omit<Prefs, 'set'>>) => void
}

const ZOOM_KEY = 'fv:zoomSensitivity'
const ZOOM_INV_KEY = 'fv:zoomInvert'

const Ctx = createContext<Prefs | null>(null)

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [showAxes, setShowAxes] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [showCrosshair, setShowCrosshair] = useState(true)
  const [katexEnabled, setKatexEnabled] = useState(true)
  const [zoomSensitivity, setZoomSensitivity] = useState<number>(() => {
    const v = Number(localStorage.getItem(ZOOM_KEY))
    return Number.isFinite(v) && v > 0 ? v : 0.0014
  })
  const [zoomInvert, setZoomInvert] = useState<boolean>(() => localStorage.getItem(ZOOM_INV_KEY) === 'true')

  const value = useMemo<Prefs>(() => ({
    showAxes, showGrid, showCrosshair, katexEnabled, zoomSensitivity, zoomInvert,
    set(p) {
      if (p.showAxes !== undefined) setShowAxes(!!p.showAxes)
      if (p.showGrid !== undefined) setShowGrid(!!p.showGrid)
      if (p.showCrosshair !== undefined) setShowCrosshair(!!p.showCrosshair)
      if (p.katexEnabled !== undefined) setKatexEnabled(!!p.katexEnabled)
      if (p.zoomSensitivity !== undefined) { setZoomSensitivity(p.zoomSensitivity); try { localStorage.setItem(ZOOM_KEY, String(p.zoomSensitivity)) } catch {} }
      if (p.zoomInvert !== undefined) { setZoomInvert(!!p.zoomInvert); try { localStorage.setItem(ZOOM_INV_KEY, String(p.zoomInvert)) } catch {} }
    }
  }), [showAxes, showGrid, showCrosshair, katexEnabled, zoomSensitivity, zoomInvert])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePreferences() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider')
  return ctx
}

