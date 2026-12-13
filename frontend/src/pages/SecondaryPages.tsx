import { About } from './About'
import { Methodology } from './Methodology'
import { Contact } from './Contact'
import { EditorialFooter } from './Editorial'
import { Vachan } from '../verification/Vachan'
import { Drishti } from '../verification/Drishti'
import { Shruti } from '../verification/Shruti'
import { Granth } from '../verification/Granth'
import { Sutra } from '../verification/Sutra'
import { verifyText, verifyImage, verifyPdf, verifyAudio, verifyWebsite } from '../verification/api'
import type { Navigate } from './navigation'
import type { Tool } from '../data/tools'
import type { Options, ReviewExtracted } from '../verification/types'

type Props = {
  route:string; tool?:Tool; navigate:Navigate; back:()=>void
  draft:string; setDraft:(value:string)=>void; websiteDraft:string; setWebsiteDraft:(value:string)=>void
  initialMode:Options['mode']; reviewingText:boolean; reviewExtracted:ReviewExtracted
}

export function SecondaryPages({route,tool,navigate,back,draft,setDraft,websiteDraft,setWebsiteDraft,initialMode,reviewingText,reviewExtracted}:Props){
  const editorial=!tool
  return <>{route==='#/about' ? <About navigate={navigate}/> :
    route==='#/methodology' ? <Methodology navigate={navigate}/> :
    route==='#/contact' ? <Contact/> :
    tool?.id === 'vachan' ? <Vachan key={route} draft={draft} change={setDraft} back={back} verify={verifyText} initialMode={initialMode} reviewingText={reviewingText}/> :
    tool?.id === 'drishti' ? <Drishti back={back} verify={verifyImage} reviewExtracted={reviewExtracted}/> :
    tool?.id === 'shruti' ? <Shruti back={back} verify={verifyAudio} reviewExtracted={reviewExtracted}/> :
    tool?.id === 'granth' ? <Granth back={back} verify={verifyPdf} reviewExtracted={reviewExtracted}/> :
    tool?.id === 'sutra' ? <Sutra draft={websiteDraft} change={setWebsiteDraft} back={back} verify={verifyWebsite} reviewExtracted={reviewExtracted}/> : null}
    {editorial&&<EditorialFooter navigate={navigate}/>}
  </>
}
