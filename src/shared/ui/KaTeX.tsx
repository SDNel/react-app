import React, { useEffect, useRef } from 'react'
import { usePreferences } from '../preferences/PreferencesProvider'
import katex from 'katex'
import 'katex/dist/katex.min.css'

export function KaTeX({ expr, display = true, fallback }: { expr: string, display?: boolean, fallback?: string }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const prefs = usePreferences()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!expr || !String(expr).trim()) {
      el.textContent = fallback || ''
      return
    }
    if (prefs.katexEnabled) {
      try { katex.render(expr, el, { throwOnError: false, displayMode: display }) } catch { el.textContent = fallback || expr }
    } else {
      el.textContent = fallback || expr
    }
  }, [expr, display, fallback, prefs.katexEnabled])
  return <div ref={ref} />
}
