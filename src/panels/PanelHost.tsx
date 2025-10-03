import React from 'react'

export type PanelRegistryItem = { id: string, title: string, component: React.ComponentType<any> }

export function PanelHost({ panels, activeId, onChange }: { panels: PanelRegistryItem[], activeId: string, onChange: (id: string)=>void }) {
  const active = panels.find(p => p.id === activeId) || panels[0]
  const Comp = active.component
  return (
    <div>
      <div className="tabs">
        {panels.map(p => (
          <button key={p.id} className={"tab" + (p.id === active.id ? ' active' : '')} onClick={() => onChange(p.id)}>
            {p.title}
          </button>
        ))}
      </div>
      <Comp />
    </div>
  )
}

