import { ArrowUpRight } from 'lucide-react'
import { tools, type Tool } from '../data/tools'

export function ToolIdentity({tool}: {tool: Tool}) {
  return <><span className="tile-icon" style={{viewTransitionName: 'icon-'+tool.id}}>{tool.id === 'vachan' ? <b>T</b> : <tool.icon />}</span>
    <span className="tool-label" style={{viewTransitionName: 'label-'+tool.id}}><strong>{tool.name}</strong><span>{tool.label}</span></span></>
}

export function ToolPicker({hover, visit, active}: {hover: (tool: Tool | null) => void, visit: (tool: Tool) => void, active: Tool | null}) {
  return <div className="orbit-menu" onPointerLeave={() => hover(null)}>
    {tools.map(tool => <div className="orbit-slot" key={tool.id}><a href={'#/workspace/'+tool.id} data-method={tool.id}
      className="tool" data-active={active?.id === tool.id}
      onPointerEnter={() => hover(tool)} onFocus={() => hover(tool)} onBlur={() => hover(null)}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault(); visit(tool)
      }}><ToolIdentity tool={tool}/><span className="tool-arrow"><ArrowUpRight /></span></a></div>)}
  </div>
}
