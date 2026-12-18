import { strings } from './strings'
import { Component, Suspense, createContext, lazy, useContext, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertCircle, ArrowRight, Check, CircleDot, Clock3, Copy, ImageOff, Upload } from 'lucide-react'
import { buyerLabels, labels, ist, localDate, type Status } from './lib/presentation'
import type { Event } from './lib/demo'
import { cva } from 'class-variance-authority'
import { CalendarDays } from 'lucide-react'
const Calendar = lazy(()=>import('./Calendar'))
const Dialog = lazy(()=>import('./dialogs').then(m=>({default:m.Modal})))
const AlertDialog = lazy(()=>import('./dialogs').then(m=>({default:m.Confirm})))
const Toasts = lazy(()=>import('./toasts'))

export const navContext = createContext<(url:string,replace?:boolean)=>void>(()=>{})
export const useNav=()=>useContext(navContext)
const button = cva('inline-flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition-[transform,box-shadow] duration-150 ease-out hover:shadow-hard active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:shadow-none', {variants:{tone:{
  primary:'bg-brand text-on-signal hover:bg-brand-dark disabled:bg-disabled disabled:text-canvas',
  secondary:'border border-line bg-raised text-ink hover:bg-hover disabled:text-muted',
}}})
export const primary = button({tone:'primary'})
export const secondary = button({tone:'secondary'})
export const input = 'min-h-11 w-full min-w-0 border border-line bg-raised px-3 py-2 text-base text-ink placeholder:text-disabled'
export const card = 'border border-line bg-raised p-5 sm:p-6'
export const heading = 'text-2xl font-semibold tracking-tight'
export const overline = 'text-xs font-bold uppercase tracking-[.17em] text-link'
export function Link({to,children,className='text-link font-semibold hover:underline',test,tour}:{to:string;children:ReactNode;className?:string;test?:string;tour?:string}){
  const go=useNav()
  return <a href={to} className={className} data-testid={test} data-tour={tour} onClick={e=>{if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();go(to)}}}>{children}</a>
}
export function Brand(){return <span className="inline-flex min-h-11 items-center font-display text-base font-bold tracking-tight text-ink sm:text-lg">{strings.productTitle}</span>}
export function Banner(){return <aside aria-label={strings.demo_environment} className="flex items-center justify-center gap-2 border-b border-line bg-panel px-4 py-2 text-center text-sm text-ink"><span className="bg-line px-2 py-0.5 text-xs font-bold tracking-wider">{strings.demo}</span>{strings.browser_only_workspace_use_sample_details}</aside>}
export function Footer(){return <footer className="border-t border-line bg-raised px-5 py-5 text-center text-sm text-muted">{strings.no_sales_or_payments_take_place}<span className="whitespace-nowrap">{strings.no_payment_details_required}</span></footer>}
export function Shell({children,wide=false,desktop=false}:{children:ReactNode;wide?:boolean;desktop?:boolean}){return <><header className="border-b border-line bg-raised"><div className="mx-auto flex min-h-16 max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 lg:px-8">{wide?<Link to="/" className="py-2"><Brand/></Link>:<Brand/>}{wide&&<Link to="/ops/login" test="home-operator-link" className={secondary}>{strings.operator_sign_in_2}<ArrowRight size={16}/></Link>}</div></header><main id="main-content" tabIndex={-1} className={wide?'flex-1':`mx-auto w-full flex-1 space-y-5 px-5 py-7 sm:py-10 ${desktop?'max-w-[1080px]':'max-w-[520px]'}`}>{children}</main><Footer/></>}
export function Sample(){return <span className="inline-flex bg-hover px-2.5 py-1 text-xs font-bold tracking-wide text-ink">{strings.sample}</span>}
const tones:Record<Status,string>={NEW:'bg-hover text-ink',SOURCING:'bg-brand text-on-signal',OFFER_RECEIVED:'bg-signal-yellow text-on-yellow',ACCEPTED:'bg-selected text-ink',READY:'bg-success text-on-signal',RECEIVED:'bg-success text-on-signal',CLOSED_FITTED:'bg-success text-on-signal',CLOSED_MISMATCH:'bg-danger text-on-signal',NO_SUPPLY:'bg-danger text-on-signal',CANCELLED:'bg-hover text-ink'}
export function Chip({status,buyer=false,test}:{status:Status;buyer?:boolean;test?:string}){return <span data-testid={test} className={'inline-flex items-center gap-1.5 border border-current px-2.5 py-1 text-xs font-semibold '+tones[status]}><CircleDot size={12}/>{(buyer?buyerLabels:labels)[status]}</span>}
export function Notice({children,error=false,test}:{children:ReactNode;error?:boolean;test?:string}){return <div role={error?'alert':undefined} data-testid={test} className={`flex items-start gap-2 border p-3 text-sm ${error?'border-danger bg-danger text-on-signal':'border-line bg-selected text-ink'}`}><AlertCircle size={17} className="mt-0.5 shrink-0"/><div>{children}</div></div>}
export function Field({name,label,hint,error,children,test,required=false,...props}:{name:string;label:string;hint?:string;error?:string;children?:ReactNode;test?:string;required?:boolean} & React.InputHTMLAttributes<HTMLInputElement>){
  const id=useId()
  return <label className="block min-w-0 space-y-1.5" htmlFor={children?undefined:id}><span className="block text-sm font-semibold">{label}{required&&' *'}</span>{children??<input {...props} id={id} name={name} data-testid={test} aria-invalid={!!error} aria-required={required} aria-describedby={error||hint?`${id}-help`:undefined} className={`${input} ${error?'border-danger':''} ${props.className??''}`}/>} {(error||hint)&&<span id={`${id}-help`} className={`block text-sm ${error?'text-danger-text':'text-muted'}`}>{error||hint}</span>}</label>
}
export function Timeline({items,buyer=false,test}:{items:Event[];buyer?:boolean;test?:string}){const rows=items.filter(v=>!buyer||v.buyerLabel);return <ol data-testid={test} className="mt-4 space-y-0">{rows.map((e,i)=><li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">{i<rows.length-1&&<span className="absolute top-3 bottom-0 left-[5px] w-px bg-line"/>}<span className="relative z-10 mt-1.5 size-3 shrink-0 border-2 border-raised bg-brand ring-1 ring-line"/><div className="min-w-0"><p className="break-words text-sm font-medium">{buyer?e.buyerLabel:e.label}</p><p className="mt-1 text-sm text-muted">{ist(e.at)}{strings.ist}{!buyer&&` · ${e.actor}`}</p></div></li>)}</ol>}
function useTrigger(){
  const [trigger]=useState(()=>document.activeElement instanceof HTMLElement?document.activeElement:null)
  return trigger
}
export function Modal(props:Omit<React.ComponentProps<typeof Dialog>,'trigger'>){
  const trigger=useTrigger()
  return <Suspense fallback={<span role="status" className="sr-only">{strings.loading_dialog}</span>}><Dialog {...props} trigger={trigger}/></Suspense>
}
export function Confirm(props:Omit<React.ComponentProps<typeof AlertDialog>,'trigger'>){
  const trigger=useTrigger()
  return <Suspense fallback={<span role="status" className="sr-only">{strings.loading_dialog}</span>}><AlertDialog {...props} trigger={trigger}/></Suspense>
}
export function CopyLink({url,test,share=false}:{url:string;test?:string;share?:boolean}){const [done,set]=useState(false),[fallback,setFallback]=useState(false);return <div className="flex flex-wrap gap-2">{done&&<Suspense fallback={null}><Toasts/></Suspense>}<button data-testid={test} type="button" className={secondary} onClick={async()=>{try{await navigator.clipboard.writeText(url);set(true)}catch{setFallback(true)}}}>{done?<Check size={16}/>:<Copy size={16}/>} {done?'Link copied':'Copy link'}</button>{share&&typeof navigator.share==='function'&&<button className={secondary} onClick={()=>void navigator.share({url}).catch(()=>{})}>{strings.share}</button>}{fallback&&<input aria-label={strings.link_to_copy} className={input} readOnly value={url} ref={el=>el?.select()}/>}</div>}
export const absolute=(path:string)=>new URL(path,location.origin).href
export const wa=(phone:string,text:string)=>`https://wa.me/${phone}?text=${encodeURIComponent(text)}`
export function Photo({src,alt}:{src:string;alt:string}){const [failed,set]=useState(false),[open,setOpen]=useState(false);if(!src)return null;return failed?<div className="flex items-center gap-2 bg-hover px-3 py-4 text-sm text-muted"><ImageOff size={18}/>{strings.photo_unavailable}</div>:<><button type="button" onClick={()=>setOpen(true)} aria-label={'Enlarge photo: '+alt} className="block min-h-11 w-full overflow-hidden bg-hover"><img width={320} height={180} loading="lazy" alt={alt} src={src} onError={()=>set(true)} className="max-h-44 w-full object-contain"/></button>{open&&<Modal title={strings.part_photo} close={()=>setOpen(false)}><img src={src} alt={alt} className="w-full rounded-lg"/></Modal>}</>}
async function compress(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024)throw Error('Use a JPEG, PNG or WebP photo up to 2 MB.')
  const bmp=await createImageBitmap(file);const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(bmp.width,bmp.height))
  canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale))
  const ctx=canvas.getContext('2d');if(!ctx){bmp.close();throw Error('This photo could not be opened.')}
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--color-on-signal').trim();ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close()
  let data=canvas.toDataURL('image/jpeg',.84)
  for(const quality of [.72,.55,.36,.2]){if(data.length<=390000)break;data=canvas.toDataURL('image/jpeg',quality)}
  if(data.length>800000)throw Error('Choose a smaller photo for the browser demo.')
  return data
}
export function PhotoPicker({value,set,label,test,error,onBusy}:{value:string;set:(v:string)=>void;label:string;test:string;error?:string;onBusy:(v:boolean)=>void}){
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState('');const ref=useRef<HTMLInputElement>(null),last=useRef<File|null>(null),id=useId()
  async function process(file:File){last.current=file;setBusy(true);onBusy(true);setFailure('');try{set(await compress(file));onBusy(false)}catch(e){setFailure(e instanceof Error?e.message:'The photo could not be opened.');onBusy(true)}finally{setBusy(false)}}
  function clear(){last.current=null;set('');setFailure('');onBusy(false);if(ref.current)ref.current.value=''}
  return <div className="space-y-2"><p id={id} className="text-sm font-semibold">{label}</p><label className="relative flex min-h-14 cursor-pointer items-center justify-center gap-2 border border-dashed border-line bg-hover px-3 text-sm font-semibold text-link focus-within:ring-2 focus-within:ring-brand"><Upload size={18}/>{value?'Replace photo':'Take or choose a photo'}<input ref={ref} type="file" aria-labelledby={id} aria-describedby={error||failure?`${id}-error`:undefined} data-testid={test+'-input'} accept="image/jpeg,image/png,image/webp" className="absolute inset-0 size-full cursor-pointer opacity-0" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void process(f)}}/></label>{busy&&<div role="status" className="flex items-center gap-2 text-sm text-muted"><progress className="w-20"/>{strings.compressing_photo}</div>}{value&&<Photo src={value} alt={label}/>} {(error||failure)&&<p id={`${id}-error`} role="alert" className="text-sm text-danger-text">{failure||error}</p>}{(value||failure)&&<div className="flex gap-2"><button type="button" disabled={busy} className={secondary} data-testid={test+'-remove'} onClick={clear}>{strings.remove_photo}</button>{failure&&last.current&&<button type="button" className={secondary} onClick={()=>last.current&&void process(last.current)}>{strings.retry}</button>}</div>}</div>
}
export function DateField({name,label,test,value,set,error,presets=false,min=0}:{name:string;label:string;test:string;value:string;set:(v:string)=>void;error?:string;presets?:boolean;min?:number}){const [calendar,setCalendar]=useState(false); const n=Date.now(),day=localDate(n).slice(0,10),tom=localDate(n+86400000).slice(0,10);return <div><Field name={name} type="datetime-local" label={label} test={test} required hint={strings.indian_standard_time_ist} value={value} error={error} onChange={e=>set(e.target.value)} min={localDate(n+min)}/><button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link" aria-expanded={calendar} onClick={()=>setCalendar(v=>!v)}><CalendarDays size={16}/> {label}{strings.calendar}</button>{calendar&&<Modal title={label} close={()=>setCalendar(false)}><Suspense fallback={<p role="status">{strings.loading_calendar}</p>}><Calendar value={value} min={localDate(n+min).slice(0,10)} max={localDate(n+30*86400000).slice(0,10)} onChange={day=>{set(day+'T'+(value.slice(11)||'12:00'));setCalendar(false)}}/></Suspense></Modal>}{presets&&<div className="mt-1 flex flex-wrap gap-x-4">{[['In 2 hours',localDate(n+7200000)],['Today 6 pm',day+'T18:00'],['Tomorrow 10 am',tom+'T10:00']].filter(([,v])=>v>=localDate(n+min)).map(([s,v])=><button key={s} type="button" className="min-h-11 text-sm font-semibold text-link hover:underline" onClick={()=>set(v)}>{s}</button>)}</div>}</div>}
export function formValues(e:FormEvent<HTMLFormElement>,extra:Record<string,string>){return {...Object.fromEntries(new FormData(e.currentTarget)),...extra}}
export function errorsFrom(issues: {path:PropertyKey[];message:string}[],form:HTMLFormElement){const errors:Record<string,string>={};for(const issue of issues){const key=String(issue.path[0]);errors[key]??=issue.message} const first=Object.keys(errors)[0];requestAnimationFrame(()=>{const el=form.querySelector<HTMLElement>(`[name="${first}"], [data-testid$="photo-input"]`);const field=form.elements.namedItem(first);if(field instanceof HTMLElement&&!(field instanceof HTMLInputElement&&field.type==='hidden'))field.focus();else if(field instanceof RadioNodeList)(field.item(0) as HTMLElement|null)?.focus();else (form.querySelector<HTMLElement>(`[data-field="${first}"]`)??el)?.focus()});return errors}
export function useMutation(){const [error,set]=useState('');return {error,run(cb:()=>void){try{cb();set('');return true}catch(e){set(e instanceof DOMException&&e.name==='QuotaExceededError'?'This browser demo is out of photo storage. Try a smaller photo.':e instanceof Error?e.message:'Something went wrong. Please try again.');return false}}}}
export function MessagePage({title,body,home=false}:{title:string;body:string;home?:boolean}){return <Shell><section className={card+' text-center'}><Clock3 size={25} className="mx-auto mb-3 text-link"/><h1 className={heading}>{title}</h1><p className="mt-2 text-muted">{body}</p>{home&&<Link to="/" className={primary+' mt-5'}>{strings.go_to_home}</Link>}</section></Shell>}
export const invalidLink=<MessagePage title={strings.this_link_is_not_valid} body={strings.check_that_you_copied_the_whole}/>
export class ErrorBoundary extends Component<{children:ReactNode},{error:boolean;ref:string}>{state={error:false,ref:''};static getDerivedStateFromError(){return {error:true,ref:Math.random().toString(36).slice(2,8).toUpperCase()}}render(){return this.state.error?<main id="main-content" className="mx-auto max-w-lg p-6"><div className={card}><h1 className={heading}>{strings.something_went_wrong}</h1><p className="my-4">{strings.reference}{this.state.ref}{strings.please_try_again}</p><button className={primary} onClick={()=>location.reload()}>{strings.try_again}</button></div></main>:this.props.children}}
