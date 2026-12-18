import { strings } from './strings'

import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'

import { canReply, change, ensure, respond, type Offer, type Request } from './lib/demo'
import { card, heading, invalidLink, MessagePage, Notice, overline, Photo, primary, Sample, secondary, Shell, useMutation } from './ui'

import { lazy, Suspense } from 'react'
import Part from './Part'
const ResponseForm=lazy(()=>import('./ResponseForm').then(m=>({default:m.ResponseForm})))
export function SupplierPage({r,o}:{r?:Request;o?:Offer}){
  const [edit,setEdit]=useState(false),[clock,setClock]=useState(Date.now()),m=useMutation()
  useEffect(()=>{const i=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(i)},[])
  if(!r||!o)return invalidLink
  const mins=Math.max(0,Math.ceil((o.expires-clock)/60000))
  if(o.expires<=clock)return <MessagePage title={strings.this_link_has_expired} body={strings.if_you_still_need_this_part}/>
  if(!canReply(r,o))return <MessagePage title={strings.this_request_is_closed} body={strings.thank_you_for_your_time}/>
  function reply(v?:NonNullable<Offer['response']>){return m.run(()=>{change(r!.id,fresh=>{const current=fresh.offers.find(x=>x.id===o!.id);ensure(current?.token===o!.token&&canReply(fresh,current));respond(fresh,o!.id,v)});setEdit(false)})}
  return <Shell desktop><div className="grid items-start gap-5 lg:grid-cols-2"><section className={card} data-testid="supplier-part"><div className="flex flex-wrap items-center justify-between gap-2"><p className={overline}>{r.ref}</p>{r.sample&&<Sample/>}</div><h1 className={heading+' mt-2'}>{strings.urgent_part_request}</h1><Part r={r}/><p className="mt-2 text-sm text-muted">{strings.area_2}{r.area}</p>{r.photo&&<div className="mt-4"><Photo src={r.photo} alt={r.partText}/></div>}<p data-testid="supplier-countdown" className="mt-4 bg-selected px-3 py-2 text-sm font-semibold text-ink">{strings.please_reply_within}{mins>=60?`${Math.floor(mins/60)} h `:''}{mins%60}{strings.min}</p></section>
  <section className={card}>
  {m.error&&<Notice error>{m.error}</Notice>}
    {edit?<><h2 className="mb-4 text-xl font-semibold">{strings.confirm_stock}</h2><Suspense fallback={<p role="status">{strings.loading}</p>}><ResponseForm r={r} o={o} onSend={reply}/></Suspense><button className={secondary+' mt-3 w-full'} onClick={()=>setEdit(false)}>{strings.go_back}</button></>
    :['confirmed','declined'].includes(o.status)?<><CheckCircle2 className="mb-3 text-success-text"/><h2 className="text-xl font-semibold">{o.status==='confirmed'?'Thank you. We will tell you if the buyer chooses your offer.':'Thank you for letting us know.'}</h2><button data-testid="supplier-edit" className={secondary+' mt-4 w-full'} onClick={()=>setEdit(true)}>{o.status==='confirmed'?'Edit my reply':'Change my mind'}</button>{o.status==='confirmed'&&<button data-testid="supplier-decline" className={secondary+' mt-2 w-full'} onClick={()=>reply()}>{strings.i_do_not_have_it}</button>}</>:<div className="grid gap-3"><button className={primary+' !min-h-14'} data-testid="supplier-have" onClick={()=>setEdit(true)}>{strings.i_have_it}</button><button className={secondary+' !min-h-14'} data-testid="supplier-decline" onClick={()=>reply()}>{strings.i_do_not_have_it}</button></div>}
  </section></div></Shell>
}

