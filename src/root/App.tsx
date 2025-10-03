import React, { useState } from 'react'
import { PanelHost } from '@panels/PanelHost'
import { PolynomialView } from '@panels/polynomial/PolynomialView'
import { RationalView } from '@panels/rational/RationalView'
import { PreferencesPanel } from '@shared/preferences/PreferencesPanel'

export function App() {
  const [active, setActive] = useState<string>('poly')
  const panels = [
    { id:'poly', title:'Polynomial', component: PolynomialView },
    { id:'rational', title:'Rational', component: RationalView }
  ]
  return (
    <div className="app">
      <div className="header">
        <h1>FunctionVisualizer — React Parity (Phase 1)</h1>
        <details style={{ marginLeft: 'auto' }}>
          <summary style={{ cursor:'pointer' }}>Preferences</summary>
          <PreferencesPanel />
        </details>
      </div>
      <PanelHost panels={panels} activeId={active} onChange={setActive} />
    </div>
  )
}
