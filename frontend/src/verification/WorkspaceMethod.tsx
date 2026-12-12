import type { Options } from './types'
import { Instrument } from '../components/Instrument'

export function WorkspaceMethod({back, busy, position = 0, mode, description, steps}: {
  back:()=>void; busy:boolean; position?:number; mode:Options['mode']; description:string; steps:string[]
}) {
  return <aside className="vachan-method" aria-labelledby="method-title">
    <div className="vachan-art" data-busy={busy}><Instrument expanded={false} toggle={back} preview position={busy?3:position}/></div>
    <div className="method-copy vachan-reveal"><h2 id="method-title">How verification works</h2>
      <p>{mode==='scam' ? 'Local rules look for pressure, requests for money or credentials, and suspicious links. A low score cannot guarantee safety.' : description}</p><ol>{steps.map(step=><li key={step}>{step}</li>)}</ol>
    </div>
  </aside>
}
