import React from 'react'
import ReactDOM from 'react-dom/client'
import { PreferencesProvider } from './shared/preferences/PreferencesProvider'
import { SceneManagerProvider } from './shared/scene/SceneManager'
import { App } from './root/App'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PreferencesProvider>
      <SceneManagerProvider>
        <App />
      </SceneManagerProvider>
    </PreferencesProvider>
  </React.StrictMode>
)

