import React from 'react'
import { usePreferences } from './PreferencesProvider'

export function PreferencesPanel() {
  const prefs = usePreferences()
  return (
    <div className="panel" style={{ padding: 8 }}>
      <div className="group">
        <label><input type="checkbox" checked={prefs.katexEnabled} onChange={e=>prefs.set({ katexEnabled: e.target.checked })}/> KaTeX enabled</label>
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
        <label style={{ marginLeft: 10 }}><input type="checkbox" checked={prefs.zoomInvert} onChange={e=>prefs.set({ zoomInvert: e.target.checked })}/> Invert scroll</label>
      </div>
    </div>
  )
}

