import type { Options } from './types'

export const modeLabels = {combined:'Combined',fact:'Fact-check',scam:'Scam-check'}

export function CheckOptions({options, setOptions, audio=false, website=false}:{
  options: Options; setOptions:(options:Options)=>void; audio?:boolean; website?:boolean
}) {
  const local=options.mode==='scam'
  return <div className="check-options">
    <fieldset>
      <legend>Analysis mode</legend>
      <div className="mode-picker">
        {(['combined','fact','scam'] as const).map(mode=>
          <button key={mode} type="button" aria-pressed={options.mode===mode}
            onClick={()=>setOptions({...options,mode})}>{modeLabels[mode]}</button>)}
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
    <p>{local ? (website?'Screen the address locally without opening the page.':'Screen locally for scam patterns without searching the web.') :
      (options.mode==='combined'?'Check claims and screen for scam patterns. ':'Check factual claims. ') +
      'Text goes to Gemini and search queries go to Tavily. Leave out private details.'}</p>
  </div>
}

export function plan(steps:string[],options:Options,website=false) {
  if(options.mode==='scam')return [...(website?['Read website address']:steps.slice(0,-4)),'Screen for scam patterns','Prepare report']
  if(options.mode==='combined')return [...steps.slice(0,-4),'Screen for scam patterns',...steps.slice(-4)]
  return steps
}
