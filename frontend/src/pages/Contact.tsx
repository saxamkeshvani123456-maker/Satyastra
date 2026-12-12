import { useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, Download } from 'lucide-react'
import { Editorial, EditorialHero, goToSection } from './Editorial'

const categories=['General inquiry','Product feedback','Bug report','Collaboration','Other']
const maxLength=2000
type Draft = {name:string;email:string;subject:string;message:string}
type Field = keyof Draft
const empty:Draft={name:'',email:'',subject:'',message:''}
const fields=['name','email','subject','message'] as const
const labels={name:'Name',email:'Email address',subject:'Subject',message:'Message'}

export function Contact(){
  const [draft,setDraft]=useState<Draft>(empty)
  const [attempted,setAttempted]=useState(false)
  const [status,setStatus]=useState('')
  const form=useRef<HTMLFormElement>(null)
  const errors={
    name:draft.name.trim()?'':'Enter your name.',
    email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(draft.email.trim())?'':'Enter a valid email address.',
    subject:categories.includes(draft.subject)?'':'Choose a subject.',
    message:draft.message.trim()?'':'Enter a message.',
  }
  function update(field:Field,value:string){
    setDraft(current=>({...current,[field]:value}))
    setStatus('')
  }
  function prepare(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    setAttempted(true)
    const invalid=fields.find(field=>errors[field])
    if(invalid){
      setStatus('Check the highlighted fields.')
      form.current?.querySelector<HTMLElement>('[name='+invalid+']')?.focus()
      return
    }
    const body='To Satyastra\nName: '+draft.name.trim()+'\nEmail: '+draft.email.trim()+'\nSubject: '+draft.subject+'\n\n'+draft.message.trim()+'\n'
    const source=event.nativeEvent as SubmitEvent
    if(source.submitter?.getAttribute('value')==='download'){
      const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}))
      const link=document.createElement('a')
      link.href=url;link.download='satyastra-contact-draft.txt';link.click()
      window.setTimeout(()=>URL.revokeObjectURL(url),1000)
      setStatus('Draft downloaded. It has not been sent.')
    }else{
      void navigator.clipboard?.writeText(body).then(()=>setStatus('Draft copied. It has not been sent.')).catch(()=>setStatus('Clipboard access is unavailable. You can download your draft instead.'))
      if(!navigator.clipboard)setStatus('Clipboard access is unavailable. You can download your draft instead.')
    }
  }
  const props=(field:Field)=>({
    id:'contact-'+field,name:field,value:draft[field],required:true,
    'aria-invalid':attempted&&Boolean(errors[field])||undefined,
    'aria-describedby':field==='message'?'error-message contact-count':'error-'+field,
  })
  return <Editorial kind="contact">
    <EditorialHero label="Contact" title="Let’s build a more informed future." position={4} jump={()=>goToSection(document.getElementById('contact-form-heading'))}>
      Share product feedback, describe a problem, or draft a note about working together.
    </EditorialHero>
    <section className="contact-section" data-editorial-reveal>
      <div className="contact-copy"><p className="section-label">Correspondence</p>
        <h2 id="contact-form-heading" tabIndex={-1}>Write to Satyastra.</h2>
        <p>Message delivery is unavailable. You can copy or download your draft. The form keeps your details in this tab and sends nothing.</p>
      </div>
      <form ref={form} className="contact-paper" noValidate onSubmit={prepare}>
        <div className="contact-fields">{fields.map(field=><div className={'contact-field contact-'+field} key={field}>
          <label htmlFor={'contact-'+field}>{labels[field]}</label>
          {field==='subject'?<select {...props(field)} onChange={event=>update(field,event.target.value)}>
            <option value="">Choose a subject</option>{categories.map(category=><option key={category}>{category}</option>)}
          </select>:field==='message'?<textarea {...props(field)} rows={6} maxLength={maxLength} onChange={event=>update(field,event.target.value)}/>:
            <input {...props(field)} type={field==='email'?'email':'text'} autoComplete={field} maxLength={field==='email'?254:120} onChange={event=>update(field,event.target.value)}/>}
          <p className="contact-error" id={'error-'+field}>{attempted&&errors[field]}</p>
          {field==='message'&&<span id="contact-count" className="contact-count">{draft.message.length.toLocaleString()} / {maxLength.toLocaleString()} characters</span>}
        </div>)}</div>
        <div className="contact-actions">
          <button className="start" type="submit" value="copy">Copy draft <span><ArrowUpRight aria-hidden="true"/></span></button>
          <button className="back" type="submit" value="download"><Download aria-hidden="true"/>Download draft</button>
        </div>
        <p role="status" className="contact-feedback">{status}</p>
      </form>
    </section>
  </Editorial>
}
