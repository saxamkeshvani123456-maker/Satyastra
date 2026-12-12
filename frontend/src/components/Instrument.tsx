import rings from '../assets/artwork/instrument.svg'
import ribbons from '../assets/artwork/ribbons.svg'
import medallion from '../assets/artwork/medallion.svg'
import emblem from '../assets/branding/emblem.svg'
import graduations from '../assets/artwork/graduations.svg'
import type { CSSProperties } from 'react'

export function Instrument({position, expanded, toggle, preview=false, shared=true}: {position:number, expanded:boolean, toggle?:()=>void, preview?:boolean, shared?:boolean}) {
  return <div className="instrument" style={{'--bearing':position*7+'deg',viewTransitionName:shared?'instrument':undefined} as CSSProperties}>
    <img className="rings" src={rings} alt="" />
    <div className="rotors"><img className="ticks" src={graduations} alt=""/>
      <svg aria-hidden="true" viewBox="0 0 540 500" className="arc inner-ring"><path pathLength="1" d="M260 93a157 157 0 0 1 130 65M135 299a143 143 0 0 0 89 90"/></svg>
      <svg aria-hidden="true" viewBox="0 0 540 500" className="arc outer-ring"><path pathLength="1" d="M355 447a214 214 0 0 0 52-32"/></svg>
    </div>
    <img className="ribbons" src={ribbons} alt="" />
    {toggle ? <button className="seal" onClick={toggle} aria-expanded={preview ? undefined : expanded} aria-label={preview ? 'Choose another tool' : expanded ? 'Return to introduction' : 'Explore verification tools'}>
      <img src={medallion} alt="" /><img className="mark" src={emblem} alt="" />
      <span className="seal-hint">{preview ? 'Choose a tool' : expanded ? 'Return' : 'Begin verification'}</span>
    </button> : <div className="seal"><img src={medallion} alt="" /><img className="mark" src={emblem} alt="" /></div>}
  </div>
}
