import React, { createContext, useContext, useMemo, useState } from 'react'

export type Scene = {
  version: number
  kind: 'polynomial' | 'rational'
  data: any
}

type SceneCtx = {
  current: Scene | null
  setScene: (s: Scene | null) => void
}

const Ctx = createContext<SceneCtx | null>(null)

export function SceneManagerProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<Scene | null>(null)
  const value = useMemo<SceneCtx>(() => ({ current, setScene: setCurrent }), [current])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSceneManager() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useSceneManager must be used within SceneManagerProvider')
  return ctx
}

