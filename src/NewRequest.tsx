import TourButton from './TourButton'
import { strings } from './strings'
import { useSchemaForm } from './forms'
import SelectField from './Select'
import { useState, type FormEvent } from 'react'
import { ArrowLeft } from 'lucide-react'
import { blockedMessage, categories, isBlocked, requestSchema, urgencies, urgencyLabel } from './lib/contracts'
import { catalog, create } from './lib/demo'
import { absolute, card, DateField, errorsFrom, Field, formValues, heading, input, Link, Modal, Notice, PhotoPicker, primary, Shell, useMutation, useNav } from './ui'

export function NewRequest(){
  const nav=useNav(), mutation=useMutation(), validate=useSchemaForm(requestSchema)
  const [id]=useState(()=>crypto.randomUUID()),[partNumber,setPart]=useState(''),[manufacturer,setBrand]=useState(''),[partText,setText]=useState(''),[category,setCategory]=useState(''),[machine,setMachine]=useState(''),[date,setDate]=useState(''),[photo,setPhoto]=useState(''),[busy,setBusy]=useState(false),[privacy,setPrivacy]=useState(false),[errors,setErrors]=useState<Record<string,string>>({})
  const blocked=isBlocked(`${partText} ${manufacturer} ${machine}`)
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||blocked)return
    validate(e,formValues(e,{idempotencyKey:id,photo,consent:new FormData(e.currentTarget).get('consent')?.toString()??''}),result=>{
      setErrors({});mutation.run(()=>{const r=create(result);nav(`/r/${r.token}?new=1`,true)})
    },(issues,form)=>setErrors(errorsFrom(issues,form)))
  }
  return <Shell desktop><div className="grid items-start gap-6 lg:grid-cols-[.64fr_1fr] lg:gap-10"><div><Link to="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted"><ArrowLeft size={16}/>{strings.home}</Link><header><h1 className={heading+' mt-2'}>{strings.request_an_urgent_part}</h1><TourButton tour="request"/></header></div>
  <form noValidate onSubmit={submit} className={card+' space-y-5'} onBlur={e=>{const target:EventTarget=e.target;if(!(target instanceof HTMLInputElement||target instanceof HTMLSelectElement)||!target.name||target.name==='website'||!target.value)return;const data=new FormData(e.currentTarget);const result=requestSchema.safeParse({...Object.fromEntries(data),idempotencyKey:id,photo,consent:data.get('consent')?.toString()??''});const issue=result.success?undefined:result.error.issues.find(i=>i.path[0]===target.name);setErrors(prev=>({...prev,[target.name]:issue?.message??''}))}}>
    {Object.values(errors).some(Boolean)&&<Notice error test="new-error-summary">{strings.review_the_highlighted_fields}</Notice>}{mutation.error&&<Notice error>{mutation.error}</Notice>}
    <input name="website" tabIndex={-1} aria-hidden="true" autoComplete="off" className="absolute -left-[9999px]"/>
    <div data-tour="part"><Field name="partNumber" label={strings.part_number} test="new-part-number" value={partNumber} onChange={e=>setPart(e.target.value)} className="font-mono" placeholder={strings.e_g_6205_2rs} autoCapitalize="characters" hint={strings.copy_it_exactly_as_printed_either} error={errors.partNumber}/></div>
    {!!catalog(partNumber).filter(p=>p[2]!==partNumber).length&&<div className="border border-line p-2"><p className="px-2 text-sm text-muted">{strings.sample_catalog_matches}</p>{catalog(partNumber).filter(p=>p[2]!==partNumber).map(([desc,brand,code,cat])=><button key={code} type="button" className="block min-h-11 w-full px-2 text-left text-sm text-link hover:bg-selected" onClick={()=>{setPart(code);setBrand(brand);setText(desc);setCategory(categories[cat])}}>{brand} {code} · {desc}</button>)}</div>}
    <Field name="manufacturer" label={strings.brand_optional} test="new-brand" value={manufacturer} onChange={e=>setBrand(e.target.value)} placeholder={strings.e_g_skf} error={errors.manufacturer}/>
    <Field name="partText" label={strings.what_is_it} test="new-description" value={partText} onChange={e=>setText(e.target.value)} required placeholder={strings.e_g_deep_groove_bearing_motor} error={errors.partText}/>
    <SelectField name="category" label={strings.category} required error={errors.category} test="new-category" value={category} set={setCategory} options={categories} placeholder={strings.choose_a_category}/>
    <div data-tour="photo"><PhotoPicker value={photo} set={setPhoto} label={strings.photo_of_the_part_or_its} test="new-photo" onBusy={setBusy}/></div>
    <div data-tour="deadline" className="grid gap-3 sm:grid-cols-[.55fr_1fr]"><Field name="quantity" label={strings.quantity} test="new-quantity" type="number" inputMode="numeric" defaultValue="1" min={1} required error={errors.quantity}/><DateField name="neededByLocal" label={strings.needed_by} test="new-needed-by" value={date} set={setDate} error={errors.neededByLocal} presets min={900000}/></div>
    <fieldset><legend className="text-sm font-semibold">{strings.how_urgent}</legend><div className="mt-2 grid grid-cols-3 gap-2">{urgencies.map((u,i)=><label key={u} className="flex min-h-11 items-center justify-center gap-1.5 border border-line px-1.5 text-sm has-checked:border-brand has-checked:bg-selected"><input type="radio" name="urgency" value={u} data-testid={`new-urgency-${i===2?'week':u}`} defaultChecked={i===0} className="accent-brand"/>{urgencyLabel[u]}</label>)}</div></fieldset>
    <Field name="baselineMinutes" label={strings.how_long_does_it_usually_take} test="new-baseline" type="number" inputMode="numeric" min={0} error={errors.baselineMinutes}/>
    <div className="border-t border-line pt-4"><h2 className="text-xl font-semibold">{strings.about_you}</h2><p className="mt-1 text-sm text-muted">{strings.use_fictional_contact_details_for_this}</p></div>
    <Field name="plantName" label={strings.plant_or_company} test="new-plant" required error={errors.plantName}/>
    <Field name="contactName" label={strings.your_name} test="new-name" required error={errors.contactName}/>
    <Field name="phone" label={strings.mobile} test="new-phone" type="tel" autoComplete="tel-national" required error={errors.phone}/>
    <Field name="area" label={strings.area} test="new-area" required placeholder={strings.e_g_bhosari} error={errors.area}/>
    <Field name="machineRef" label={strings.machine_or_line_reference_optional} value={machine} onChange={e=>setMachine(e.target.value)} error={errors.machineRef}/>
    <label className="flex min-h-11 items-start gap-2 text-sm"><input name="consent" type="checkbox" data-testid="new-consent" className="mt-1 size-4 accent-brand" aria-invalid={!!errors.consent} aria-describedby={errors.consent?'new-consent-help':undefined}/>{strings.i_agree_to_my_details_being}</label>{errors.consent&&<p id="new-consent-help" className="text-sm text-danger-text">{errors.consent}</p>}
    <button type="button" className="min-h-11 text-sm font-semibold text-link hover:underline" onClick={()=>setPrivacy(true)}>{strings.privacy_summary}</button>
    {blocked&&<Notice error>{blockedMessage}</Notice>}
    <button className={primary+' w-full'} data-testid="new-submit" data-tour="submit" disabled={blocked||busy}>{strings.send_request}</button>
  </form></div>{privacy&&<Modal title={strings.privacy_summary} close={()=>setPrivacy(false)}><p className="text-sm text-muted">{strings.this_demo_saves_data_and_compressed}</p></Modal>}</Shell>
}

