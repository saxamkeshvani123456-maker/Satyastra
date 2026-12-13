import type { Options } from './types'
import { Layers3, ScanSearch, ShieldAlert } from 'lucide-react'

export const modeLabels = {combined:'Combined',fact:'Fact-check',scam:'Scam-check'}
const investigations = {
  fact: { Icon: ScanSearch, detail: 'Investigate claims against published evidence.' },
  scam: { Icon: ShieldAlert, detail: 'Screen for scam warning signs with local rules.' },
  combined: { Icon: Layers3, detail: 'Check facts and screen for scams in one report.' },
}

export function CheckOptions({options, setOptions, retrySeconds, audio=false, website=false}:{
  options: Options; setOptions:(options:Options)=>void; retrySeconds:number; audio?:boolean; website?:boolean
}) {
  const local=options.mode==='scam'
  return <div className="check-options">
    <fieldset>
      <legend>Analysis mode</legend>
      <div className="mode-picker">
        {(['fact','scam','combined'] as const).map(mode=>{
          const {Icon,detail}=investigations[mode]
          return <button key={mode} type="button" aria-label={modeLabels[mode]} aria-describedby={`mode-${mode}`}
            aria-pressed={options.mode===mode} onClick={()=>setOptions({...options,mode})}>
            <Icon aria-hidden="true"/><strong>{modeLabels[mode]}</strong><small id={`mode-${mode}`}>{detail}</small>
          </button>
        })}
      </div>
    </fieldset>
    <div className="check-selects">
      {!local&&<label>Check depth
        <select value={options.depth} onChange={event=>setOptions({...options,depth:event.target.value as Options['depth']})}>
          <option value="quick">Quick · up to 3 claims</option>
          <option value="deep">Deep · up to 10 claims</option>
        </select>
      </label>}
      {audio&&<label>Spoken language
        <select value={options.language} onChange={event=>setOptions({...options,language:event.target.value as Options['language']})}>
          <option value="auto">Auto-detect</option><option value="hi">Hindi</option><option value="en">English</option>
        </select>
      </label>}
    </div>
    {!local&&<p key={options.depth} className="mode-note">{options.depth==='quick'
      ? 'Prioritizes up to three claims.' : 'Investigates up to ten claims. Follow-up searches can require more processing and provider requests.'}</p>}
    {retrySeconds>0&&<p role="status">Retry available in {retrySeconds} s.</p>}
    <p>{local ? (website?'Screen the address locally without opening the page.':'Screen locally for scam patterns without searching the web.') :
      'Online checks send text to Gemini and search queries to Tavily. Leave out private details.'}</p>
  </div>
}

export function plan(steps:string[],options:Options,website=false) {
  if(options.mode==='scam')return [...(website?['Read website address']:steps.slice(0,-4)),'Screen for scam patterns','Prepare report']
  if(options.mode==='combined')return [...steps.slice(0,-4),'Screen for scam patterns',...steps.slice(-4)]
  return steps
}
