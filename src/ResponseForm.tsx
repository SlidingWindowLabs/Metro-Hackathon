import { strings } from './strings'
import { useSchemaForm } from './forms'
import { useState, type FormEvent } from 'react'

import { localDate, responseSchema } from './lib/contracts'
import { type Offer, type Request } from './lib/demo'
import { DateField, errorsFrom, Field, formValues, input, Notice, PhotoPicker, primary } from './ui'

export function ResponseForm({r,o,onSend,manual=false}:{r:Request;o:Offer;onSend:(a:NonNullable<Offer['response']>,source?:string,distance?:Offer['distance'])=>boolean;manual?:boolean}){
  const v=o.response, validate=useSchemaForm(responseSchema)
  const [id]=useState(()=>crypto.randomUUID()),[qty,setQty]=useState(String(v?.quantityAvailable??r.quantity)),[ready,setReady]=useState(v&&v.readyByLocal>Date.now()?localDate(v.readyByLocal):''),[photo,setPhoto]=useState(v?.photo??''),[busy,setBusy]=useState(false),[errors,setErrors]=useState<Record<string,string>>({})
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return
    const data=formValues(e,{idempotencyKey:id,photo})
    validate(e,data,parsed=>{setErrors({});onSend(parsed,manual?String(data.source):undefined,manual?data.distance as Offer['distance']:undefined)},(issues,form)=>setErrors(errorsFrom(issues,form)))
  }
  return <form onSubmit={submit} noValidate className="space-y-4">
    {!!Object.keys(errors).length&&<Notice error>{strings.review_the_highlighted_fields}</Notice>}
    {manual&&<div className="grid gap-3 sm:grid-cols-2"><Field name="source" label={strings.source}><select name="source" className={input}><option value="phone">{strings.phone}</option><option value="whatsapp">{strings.whatsapp}</option><option value="in_person">{strings.in_person}</option></select></Field><Field name="distance" label={strings.distance}><select name="distance" className={input} defaultValue={o.distance}>{['Unknown','Under 5 km','5–15 km','Over 15 km'].map(d=><option key={d}>{d}</option>)}</select></Field></div>}
    <fieldset><legend className="text-sm font-semibold">{strings.condition}</legend><div className="mt-1 flex flex-wrap gap-2">{[['new_sealed','New, sealed','sealed'],['new_open','New, opened','open']].map(([val,label,suffix])=><label key={val} className="flex min-h-11 items-center gap-2 border border-line px-3 text-sm has-checked:border-brand has-checked:bg-selected"><input type="radio" name="condition" value={val} data-testid={`supplier-condition-${suffix}`} defaultChecked={val===(v?.condition??'new_sealed')} className="accent-brand"/>{label}</label>)}</div></fieldset>
    <Field name="partNumberConfirmed" label={strings.part_number_printed_on_the_item} test="supplier-part-number" defaultValue={v?.partNumberConfirmed??r.partNumber} required className="font-mono" error={errors.partNumberConfirmed}/>
    <div className="grid grid-cols-2 gap-3"><Field name="quantityAvailable" label={strings.quantity_available} test="supplier-qty" type="number" inputMode="numeric" value={qty} onChange={e=>setQty(e.target.value)} required error={errors.quantityAvailable}/><Field name="unitPriceInr" label={strings.price_per_piece_rs} test="supplier-price" inputMode="decimal" defaultValue={v?.unitPriceInr} required error={errors.unitPriceInr}/></div>
    {Number(qty)>0&&Number(qty)<r.quantity&&<Notice>{strings.the_buyer_asked_for}{r.quantity}{strings.you_are_offering}{qty}.</Notice>}
    <DateField name="readyByLocal" label={strings.ready_by} test="supplier-ready-by" value={ready} set={setReady} error={errors.readyByLocal}/>
    <fieldset><legend className="text-sm font-semibold">{strings.collection}</legend>{[['pickup','I will hold it for pickup','pickup'],['delivery','I can deliver','deliver']].map(([val,label,suffix])=><label key={val} className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="deliveryMode" value={val} defaultChecked={val===(v?.deliveryMode??'pickup')} data-testid={`supplier-delivery-${suffix}`} className="accent-brand"/>{label}</label>)}</fieldset>
    <PhotoPicker value={photo} set={setPhoto} label={strings.photo_of_the_actual_item_and} test="supplier-photo" onBusy={setBusy} error={errors.photo}/>
    <Field name="notes" label={strings.notes_optional} error={errors.notes} test="supplier-notes" defaultValue={v?.notes}/>
    <button className={primary+' w-full'} data-testid="supplier-submit" disabled={busy}>{manual?'Save manual offer':v?'Save changes':'Send confirmation'}</button>
  </form>
}

