import { useEffect, useState } from 'react'

function isReadyNow() {
  // Gate on FunctionViz being present; constructors will be read from globalThis inside EngineHost.
  return typeof (globalThis as any).FunctionViz !== 'undefined'
}

export function useEngineReady() {
  const [ready, setReady] = useState<boolean>(isReadyNow())
  useEffect(() => {
    if (ready) return
    let raf = 0
    const tick = () => {
      if (isReadyNow()) { setReady(true); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [ready])
  return ready
}
