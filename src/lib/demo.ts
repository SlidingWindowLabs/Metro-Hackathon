import { type OfferStatus, type Status, type Urgency, type requestSchema, type responseSchema, type distances } from './contracts'
import type { z } from 'zod'

export type Supplier = {id:string; name:string; type:string; area:string; category:number; brand:string}
export const suppliers:Supplier[] = [
  ['Precision Bearing Co.','Dealer','Bhosari',0,'SKF'],['Deccan Industrial Supply','Dealer','Chakan',1,'Gates'],['Pimpri Pneumatics','Dealer','Pimpri',2,'Festo'],['Axial Motion Works','Repair shop','Chakan',4,'Siemens'],
  ['Northside Electricals','Dealer','Bhosari',3,'Schneider'],['Orbit Bearing House','Dealer','Pimpri',0,'NSK'],['Chakan Drive Solutions','Repair shop','Chakan',1,'Fenner'],['Metro Control Components','Dealer','Talegaon',3,'Omron'],
  ['Vantage Air Systems','Dealer','Bhosari',2,'SMC'],['Summit Motor Works','Repair shop','Pimpri',4,'ABB'],['Westline Engineering','Dealer','Talegaon',5,'Bosch'],['Blue Ridge Bearings','Dealer','Chakan',0,'FAG'],
].map(([name,type,area,category,brand],i)=>({id:`supplier-${i}`,name:String(name),type:String(type),area:String(area),category:Number(category),brand:String(brand)}))
export const supplierFor = (id:string) => suppliers.find(s=>s.id===id)!
type Response = z.output<typeof responseSchema>
export type Offer = {id:string; supplierId:string; token:string; expires:number; status:OfferStatus; sent:number; responded?:number; distance:typeof distances[number]; response?:Response; versions?:Response[]; source?:string}
export type Event = {id:string; at:number; type:string; actor:string; label:string; buyerLabel?:string; offerId?:string; matches?:boolean}
export type Request = {
  id:string; ref:string; token:string; sample:boolean; created:number; status:Status; partText:string; manufacturer:string; partNumber:string; normalized:string; category:string; quantity:number; needed:number; urgency:Urgency; photo:string; baseline?:number;
  plant:string; contact:string; phone:string; area:string; machine:string; events:Event[]; offers:Offer[]; mismatch:number
}
export const now = () => Date.now()
export const token = () => crypto.randomUUID().replace(/-/g,'')
export const pre = (r:Request) => ['NEW','SOURCING','OFFER_RECEIVED'].includes(r.status)
export const terminal = (s:Status) => ['CLOSED_FITTED','NO_SUPPLY','CANCELLED'].includes(s)
export const accepted = (r:Request) => r.offers.find(o=>o.status==='accepted')
export const canReply=(r:Request,o:Offer)=> pre(r) && !!o.token && o.expires>now() && ['requested','confirmed','declined','no_reply'].includes(o.status)
export function event(r:Request,type:string,actor:string,label:string,buyerLabel?:string,extra:Partial<Event>={}) {
  r.events.unshift({id:token(),at:now(),type,actor,label,buyerLabel,...extra})
}
const key = 'missing-part-browser-demo-v1'
export const updateEvent = 'missing-part-change'
let cache: Request[] | undefined
let raw: string | null | undefined
export const samplePhoto = 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#e8eef6"/><circle cx="160" cy="90" r="60" fill="none" stroke="#647996" stroke-width="15"/><circle cx="160" cy="90" r="25" fill="none" stroke="#8ea3bf" stroke-width="11"/><circle cx="160" cy="90" r="43" fill="none" stroke="#3d5679" stroke-width="9" stroke-dasharray="10 12"/><text x="16" y="162" font-family="sans-serif" font-size="12" fill="#334155">SAMPLE • ILLUSTRATION</text></svg>')
const parts = [
  ['Deep groove ball bearing','SKF','6205-2RS',0],['Classical V-belt','Gates','B52',1],['Push-in straight fitting','Festo','QS-6',2],['Three-pole contactor','Schneider','LC1D25',3],['Helical gearbox input shaft','Siemens','G38-IN',4],['Synchronous timing belt','Fenner','HTD-450',1],['Angular contact bearing','NSK','7204-B',0],['Compact pneumatic fitting','SMC','KQ2H08',2],
  ['Panel relay','Omron','MY2N',3],['Motor shaft coupling','ABB','M2BAX-90',4],['Shielded ball bearing','FAG','6206-ZZ',0],['Tapered roller bearing','SKF','30205',0],
] as const
export function catalog(query:string) {
  const norm=(v:string)=>v.toUpperCase().replace(/[\s./-]/g,'')
  return query.trim().length<2?[]:parts.filter(p=>norm(p[2]).includes(norm(query))||p[0].toLowerCase().includes(query.toLowerCase())).slice(0,5)
}
function seed():Request[] {
  const current=now()
  const status:Status[]=['NEW','SOURCING','OFFER_RECEIVED','ACCEPTED','READY','RECEIVED','CLOSED_FITTED','CLOSED_FITTED','CLOSED_FITTED','CLOSED_FITTED','NO_SUPPLY','CLOSED_FITTED']
  return parts.map(([partText,manufacturer,partNumber,cat],i)=>{
    const created=current-(i===0?8:i===1?38:i===2?76:180+i*80)*60000
    const needed=i<6?current+(i+1)*3600000:created+150*60000
    const r:Request={id:`sample-${i+1}`,ref:`MP-${['4F2K','7H8P','2Q9N','6A3T','3K8D','5M4R','9L2V','2X6B','8H4J','4N7C','6R3G','7T2Q'][i]}`,token:token(),sample:true,created,status:status[i],partText,manufacturer,partNumber,normalized:partNumber.replace(/-/g,''),category:['Bearings','Belts and pulleys','Pneumatic fittings and tubing','Contactors and relays','Motors and gearbox parts'][cat],quantity:i===2?20:i===1?3:2,needed,urgency:i===0?'now':i<5?'today':'this_week',photo:samplePhoto,baseline:120+(i%4)*60,plant:'Sample Works',contact:'Demo buyer',phone:'',area:['Bhosari','Chakan','Pimpri'][i%3],machine:'',events:[],offers:[],mismatch:0}
    const add=(type:string,actor:string,label:string,at:number,buyerLabel?:string,extra:Partial<Event>={})=>event(r,type,actor,label,buyerLabel,{at,...extra})
    add('REQUEST_CREATED','buyer','Request created by buyer',created,'Request received')
    if(i>0) {
      for(let j=0;j<(i===2?3:1);j++) {
        const s=suppliers[(i+j)%suppliers.length]
        const o:Offer={id:token(),token:token(),supplierId:s.id,expires:current+86400000,status:'requested',sent:created+6*60000,distance:'Under 5 km'}
        r.offers.push(o); add('OFFER_REQUESTED','operator',`Sent to ${s.name}`,o.sent,'We contacted a nearby supplier',{offerId:o.id})
        if(i>=2 && i!==10 && j!==2){
          o.status=i===2?'confirmed':'accepted'; o.responded=created+(20+i+j*9)*60000
          o.response={idempotencyKey:crypto.randomUUID(),condition:'new_sealed',partNumberConfirmed:partNumber,quantityAvailable:r.quantity-j,unitPriceInr:1240+j*50,readyByLocal:needed-3600000+j*900000,deliveryMode:'pickup',photo:samplePhoto,notes:''}
          add('OFFER_CONFIRMED','supplier',`${s.name} confirmed stock`,o.responded,'A supplier confirmed stock',{offerId:o.id})
          if(i>=3)add('OFFER_ACCEPTED','buyer',`Buyer accepted ${s.name}`,created+45*60000,'You accepted an offer',{offerId:o.id})
          if(i>=5){add('PHYSICAL_CHECK','operator',i===8?'Physical check: does not match':'Physical check: matches',created+102*60000,undefined,{offerId:o.id,matches:i!==8});add('RECEIVED','buyer','Buyer received the part',created+(i===9?180:110)*60000,'You marked the part as received')}
          if(r.status==='CLOSED_FITTED')add('OUTCOME_FITTED','buyer','Part fitted',created+190*60000,'You confirmed the part fitted')
        }
      }
    }
    r.events.sort((a,b)=>b.at-a.at)
    return r
  })
}
export function snapshot(): Request[] {
  const value=localStorage.getItem(key)
  if(cache&&raw===value)return cache
  raw=value
  if(value) { try { const parsed=JSON.parse(value); if(Array.isArray(parsed)) return cache=parsed as Request[] } catch { /* fall back to sample data */ } }
  cache=seed()
  try { raw=JSON.stringify(cache); localStorage.setItem(key,raw) } catch { raw=value }
  return cache
}
export function subscribe(fn:()=>void) {
  window.addEventListener(updateEvent,fn); window.addEventListener('storage',fn)
  return ()=>{window.removeEventListener(updateEvent,fn);window.removeEventListener('storage',fn)}
}
function commit(records:Request[]) {
  const value=JSON.stringify(records)
  localStorage.setItem(key,value)
  cache=records;raw=value
  window.dispatchEvent(new Event(updateEvent))
}
export function change(id:string, cb:(r:Request)=>void) {
  const records=structuredClone(snapshot())
  const r=records.find(x=>x.id===id)
  if(!r)throw Error('This request is no longer available.')
  cb(r);commit(records)
}
export const ensure=(ok:unknown,message='This just changed. Review the latest status and try again.')=>{if(!ok)throw Error(message)}
export function create(input:z.output<typeof requestSchema>) {
  const records=snapshot(), old=records.find(r=>r.id===input.idempotencyKey)
  if(old)return old
  const id=input.idempotencyKey
  const r:Request={id,ref:`MP-${id.slice(0,6).toUpperCase()}`,token:token(),sample:false,created:now(),status:'NEW',partText:input.partText,manufacturer:input.manufacturer,partNumber:input.partNumber,normalized:input.partNumber.toUpperCase().replace(/[\s./-]/g,''),category:input.category,quantity:input.quantity,needed:input.neededByLocal,urgency:input.urgency,photo:input.photo,baseline:input.baselineMinutes,plant:input.plantName,contact:input.contactName,phone:input.phone,area:input.area,machine:input.machineRef,events:[],offers:[],mismatch:0}
  event(r,'REQUEST_CREATED','buyer','Request created by buyer','Request received');commit([r,...records]);return r
}
export function send(r:Request,ids:string[]) {
  ensure(pre(r)&&ids.length>=1&&ids.length<=5&&r.offers.length+ids.length<=10&&new Set(ids).size===ids.length,'Select up to five new suppliers, with a maximum of ten per request.')
  const links=ids.map(supplierId=>{
    ensure(suppliers.some(s=>s.id===supplierId)&&!r.offers.some(o=>o.supplierId===supplierId),'This supplier has already been contacted.')
    const offer:Offer={id:token(),supplierId,status:'requested',token:token(),sent:now(),expires:now()+86400000,distance:'Unknown'}
    r.offers.push(offer);event(r,'OFFER_REQUESTED','operator',`Sent to ${supplierFor(supplierId).name}`,'We contacted a nearby supplier',{offerId:offer.id})
    return offer
  })
  if(r.status==='NEW')r.status='SOURCING'
  return links
}
export function respond(r:Request,id:string,response?:Response,source?:string, distance?:Offer['distance']) {
  const o=r.offers.find(o=>o.id===id)!
  if(response && o?.response?.idempotencyKey===response.idempotencyKey)return
  if(!response&&o?.status==='declined')return
  ensure(o && (source ? pre(r)&&['requested','confirmed','declined','no_reply'].includes(o.status):canReply(r,o)))
  const s=supplierFor(o.supplierId), amended=!!o.response
  if(o.response)o.versions=[...(o.versions??[]),o.response]
  o.response=response;o.status=response?'confirmed':'declined';o.responded=now();o.source=source
  if(distance)o.distance=distance
  if(r.offers.some(x=>x.status==='confirmed'))r.status='OFFER_RECEIVED'
  else if(r.status==='OFFER_RECEIVED')r.status='SOURCING'
  event(r,response?(amended?'OFFER_AMENDED':'OFFER_CONFIRMED'):'OFFER_DECLINED',source?'operator':'supplier',`${s.name} ${response?(amended?'amended the offer':'confirmed stock'):'declined'}`,response?(amended?'A supplier updated an offer':'A supplier confirmed stock'):undefined,{offerId:id})
}
export function accept(r:Request,id:string,version:string) {
  const o=r.offers.find(o=>o.id===id)
  ensure(pre(r)&&o?.status==='confirmed'&&o.response?.idempotencyKey===version)
  r.offers.forEach(x=>{if(x.id===id)x.status='accepted';else if(x.status==='confirmed')x.status='not_selected';else if(x.status==='requested')x.status='withdrawn'})
  r.status='ACCEPTED';event(r,'OFFER_ACCEPTED','buyer',`Buyer accepted ${supplierFor(o!.supplierId).name}`,'You accepted an offer',{offerId:id})
}
export function allowed(r:Request):Status[] {
  switch(r.status){
    case 'NEW':return ['SOURCING','CANCELLED']
    case 'SOURCING':return ['NO_SUPPLY','CANCELLED']
    case 'OFFER_RECEIVED':return ['SOURCING','CANCELLED']
    case 'ACCEPTED':return ['READY']
    case 'READY':return ['RECEIVED']
    case 'RECEIVED':return ['CLOSED_FITTED']
    case 'NO_SUPPLY':return ['SOURCING','CANCELLED']
    case 'CLOSED_MISMATCH':return ['SOURCING']
    default:return []
  }
}
export function transition(r:Request,to:Status,actor:'buyer'|'operator',reason?:string) {
  ensure(actor==='operator'?allowed(r).includes(to):((to==='CANCELLED'&&pre(r))||(to==='RECEIVED'&&['READY','ACCEPTED'].includes(r.status))||(['CLOSED_FITTED','CLOSED_MISMATCH'].includes(to)&&r.status==='RECEIVED')))
  if(to==='RECEIVED'&&r.status==='ACCEPTED'){
    r.status='READY'
    event(r,'STATUS_CHANGED','system','Receipt confirmed readiness','Your part is ready or on its way')
  }
  r.status=to
  if(to==='CLOSED_MISMATCH'){
    const o=accepted(r);if(o)o.status='withdrawn'
    r.mismatch++;event(r,'OUTCOME_MISMATCH',actor,`Part did not fit: ${reason}`,'You reported the part did not fit. We are looking again')
    r.status='SOURCING'
    event(r,'STATUS_CHANGED','system','Sourcing reopened after mismatch')
    return
  }
  const specific:Partial<Record<Status,[string,string,string]>>={RECEIVED:['RECEIVED','Part marked received','You marked the part as received'],CLOSED_FITTED:['OUTCOME_FITTED','Part fitted','You confirmed the part fitted'],CANCELLED:['REQUEST_CANCELLED','Request cancelled','Request cancelled']}
  const detail=specific[to]
  event(r,detail?.[0]??'STATUS_CHANGED',actor,detail?.[1]??`Status set to ${to.replace(/_/g,' ').toLowerCase()}`,detail?.[2]??(to==='READY'?'Your part is ready or on its way':to==='NO_SUPPLY'?'We could not find stock yet':undefined))
}
