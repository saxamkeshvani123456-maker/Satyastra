import { About } from './About'
import { Methodology } from './Methodology'
import { Contact } from './Contact'
import { EditorialFooter } from './Editorial'
import { Vachan } from '../verification/Vachan'
import { Drishti } from '../verification/Drishti'
import { Shruti } from '../verification/Shruti'
import { Granth } from '../verification/Granth'
import { Sutra } from '../verification/Sutra'
import { verifier, verifyWebsite } from '../verification/api'
import type { ImageReport, Report } from '../verification/types'
import type { AudioReport } from '../verification/shrutiDemo'
import type { DocumentReport } from '../verification/granthDemo'
import type { Navigate } from './navigation'
import type { Tool } from '../data/tools'

const verifyText=verifier<string,Report>('vachan')
const verifyImage=verifier<File,ImageReport>('drishti')
const verifyPdf=verifier<File,DocumentReport>('granth')
const verifyAudio=verifier<File,AudioReport>('shruti')

type Props = {
  route:string; tool?:Tool; navigate:Navigate; back:()=>void
  draft:string; setDraft:(value:string)=>void; websiteDraft:string; setWebsiteDraft:(value:string)=>void
}

export function SecondaryPages({route,tool,navigate,back,draft,setDraft,websiteDraft,setWebsiteDraft}:Props){
  const editorial=!tool
  return <>{route==='#/about' ? <About navigate={navigate}/> :
    route==='#/methodology' ? <Methodology navigate={navigate}/> :
    route==='#/contact' ? <Contact/> :
    tool?.id === 'vachan' ? <Vachan draft={draft} change={setDraft} back={back} verify={verifyText}/> :
    tool?.id === 'drishti' ? <Drishti back={back} verify={verifyImage}/> :
    tool?.id === 'shruti' ? <Shruti back={back} verify={verifyAudio}/> :
    tool?.id === 'granth' ? <Granth back={back} verify={verifyPdf}/> :
    tool?.id === 'sutra' ? <Sutra draft={websiteDraft} change={setWebsiteDraft} back={back} verify={verifyWebsite}/> : null}
    {editorial&&<EditorialFooter navigate={navigate}/>}
  </>
}
