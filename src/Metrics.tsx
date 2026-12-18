import { strings } from './strings'
import DataTable from './DataTable'
import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, BarChart3, CheckCircle2, Clock3, Download, PackageCheck, Rows3 } from 'lucide-react'
import { ist, labels, localDate, states } from './lib/presentation'
import { percentage, withinDate } from './lib/metrics-display'
import { suppliers, type Request } from './lib/demo'
import { card, Chip, heading, input, Link, Notice, primary, Sample, secondary, useNav } from './ui'

const median=(values:number[])=>{const a=[...values].sort((x,y)=>x-y),n=a.length;return n?(a[Math.floor(n/2)]+a[Math.floor((n-1)/2)])/2:undefined}
const mins=(a:number,b:number)=>Math.max(0,(a-b)/60000)
const nMin=(v:number|undefined)=>v==null?'—':`${new Intl.NumberFormat('en-IN',{maximumFractionDigits:1}).format(v)} min`
const small='Too few requests for a percentage.'
function summarize(data:Request[],sample:boolean){
  const records=data.filter(r=>sample||!r.sample)
  const rows=records.map(r=>{
    const first=(type:string)=>r.events.filter(e=>e.type===type).reduce<number|undefined>((a,e)=>a===undefined?e.at:Math.min(a,e.at),undefined)
    const confirmed=first('OFFER_CONFIRMED'),accepted=first('OFFER_ACCEPTED'),received=first('RECEIVED')
    return {r,first:confirmed==null?undefined:mins(confirmed,r.created),accept:accepted==null?undefined:mins(accepted,r.created),receipt:received==null?undefined:mins(received,r.created),onTime:received==null?undefined:received<=r.needed,fitted:first('OUTCOME_FITTED')!=null}
  })
  const times=(key:'first'|'accept'|'receipt')=>{const values=rows.flatMap(x=>x[key]===undefined?[]:[x[key]]);return {n:values.length,median:median(values)}}
  const offers=records.flatMap(r=>r.offers.map(o=>({o,r})))
  const everConfirmed=(r:Request,id:string)=>r.events.some(e=>e.type==='OFFER_CONFIRMED'&&e.offerId===id)
  const confirmed=offers.filter(({o,r})=>everConfirmed(r,o.id))
  const matched=confirmed.filter(({o,r})=>r.events.find(e=>e.type==='PHYSICAL_CHECK'&&e.offerId===o.id)?.matches===true).length
  const checked=confirmed.filter(({o,r})=>r.events.some(e=>e.type==='PHYSICAL_CHECK'&&e.offerId===o.id)).length
  const bySupplier=suppliers.flatMap(s=>{
    const own=offers.filter(({o})=>o.supplierId===s.id);if(!own.length)return []
    const response=own.flatMap(({o,r})=>{const first=r.events.filter(e=>e.offerId===o.id&&['OFFER_CONFIRMED','OFFER_DECLINED','OFFER_AMENDED'].includes(e.type)).reduce<number|undefined>((a,e)=>a===undefined?e.at:Math.min(a,e.at),undefined);return first==null?[]:[mins(first,o.sent)]})
    return [{s,sent:own.length,confirmed:own.filter(({o,r})=>everConfirmed(r,o.id)).length,n:response.length,avg:response.length?response.reduce((a,b)=>a+b,0)/response.length:undefined}]
  })
  return {rows,bySupplier,total:rows.length,ttfc:times('first'),accept:times('accept'),receipt:times('receipt'),onTime:rows.filter(r=>r.onTime).length,matched,checked,confirmed:confirmed.length,fitted:rows.filter(r=>r.fitted).length}
}
const MetricsCharts=lazy(()=>import('./MetricsCharts'))
const csv=(rows:(string|number|undefined)[][])=>rows.map(row=>row.map(value=>{let s=String(value??'');if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return `"${s.replace(/"/g,'""')}"`}).join(',')).join('\r\n')
function download(records:Request[],sample:boolean,type:string){
  const v=summarize(records,sample)
  const rows:(string|number|undefined)[][]=type==='requests'?
    [['Reference','Created UTC','Status','Part','First confirmed offer (min)','Usual sourcing time (min)','On time','Sample','Timeline'],...v.rows.map(({r,first,onTime})=>[r.ref,new Date(r.created).toISOString(),labels[r.status],r.partText,first,r.baseline,onTime===undefined?'':onTime?'yes':'no',r.sample?'yes':'no',r.events.map(e=>`${new Date(e.at).toISOString()} ${e.label}`).join(' | ')])]:
    [['Metric','Count','Denominator','Median minutes','Sample included'],['Requests',v.total,v.total,undefined,sample?'yes':'no'],['Time to first confirmed offer',v.ttfc.n,v.total,v.ttfc.n>=10?v.ttfc.median:undefined],['Time to acceptance',v.accept.n,v.total,v.accept.n>=10?v.accept.median:undefined],['Time to receipt',v.receipt.n,v.total,v.receipt.n>=10?v.receipt.median:undefined],['Fulfilment',v.onTime,v.total],['Confirmation accuracy',v.matched,v.confirmed],['Offers physically checked',v.checked,v.confirmed],['Technical acceptance',v.fitted,v.receipt.n],[],['Supplier','Sent','Confirmed','Average response (min)','Responded'],...v.bySupplier.map(x=>[x.s.name,x.sent,x.confirmed,x.n>=10?x.avg:undefined,x.n])]
  const url=URL.createObjectURL(new Blob(['\ufeff',csv(rows)],{type:'text/csv;charset=utf-8;'})),a=document.createElement('a');a.href=url;a.download=`missing-part-${type}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const th='px-3 py-3 text-left text-sm font-semibold text-muted', td='border-t border-line px-3 py-3 text-sm'
export function Metrics({records,search,exportPage=false}:{records:Request[];search:string;exportPage?:boolean}){
  const p=new URLSearchParams(search),sample=p.get('includeSample')==='1',type=p.get('type')==='requests'?'requests':'metrics',go=useNav()
  const [exportType,setExport]=useState('metrics')
  const start=p.get('from')??'',end=p.get('to')??''
  const filtered=records.filter(r=>withinDate(localDate(r.created).slice(0,10),start,end))
  const v=summarize(filtered,sample)
  const query=(updates:Record<string,string>)=>{const next=new URLSearchParams(search);for(const [k,val] of Object.entries(updates)){if(val)next.set(k,val);else next.delete(k)}const q=next.toString();return q?'?'+q:''}
  useEffect(()=>{if(exportPage&&p.has('type'))download(filtered,sample,type)},[exportPage,type,sample,start,end])
  if(exportPage)return <><Link to={'/ops/metrics'+query({type:''})} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted"><ArrowLeft size={16}/>{strings.metrics}</Link><section className={card}><h1 className={heading}>{strings.export_csv}</h1><p className="my-3 text-sm text-muted">{strings.download_browser_demo}{type}. {sample?'Sample data is included.':'Sample data is excluded.'}</p><button className={primary} onClick={()=>download(filtered,sample,type)}><Download size={16}/>{strings.download}{type}</button></section></>
  const cards=[
    {label:'Requests',value:String(v.total),meta:`${v.ttfc.n} with confirmed offers · ${v.accept.n} accepted`,icon:Rows3},
    {label:'First confirmed offer',value:v.ttfc.n>=10?nMin(v.ttfc.median):`${v.ttfc.n} of ${v.total}`,meta:v.ttfc.n>=10?`Median · n = ${v.ttfc.n}`:'Requests with a confirmed offer',icon:Clock3},
    {label:'Fulfilment',value:percentage(v.onTime,v.total)||`${v.onTime} of ${v.total}`,meta:`${v.onTime} of ${v.total} requests received on time`,icon:PackageCheck},
    {label:'Confirmation accuracy',value:percentage(v.matched,v.confirmed,v.total)||`${v.matched} of ${v.confirmed}`,meta:`${v.matched} matched · ${v.checked} physically checked · ${v.confirmed} confirmed`,icon:CheckCircle2},
    {label:'Technical acceptance',value:percentage(v.fitted,v.receipt.n,v.total)||`${v.fitted} of ${v.receipt.n}`,meta:`${v.fitted} of ${v.receipt.n} received requests marked fitted`,icon:BarChart3},
  ]
  return <><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="mt-2 text-3xl font-semibold tracking-tight">{strings.metrics_2}</h1></div><div className="flex flex-wrap items-end gap-2"><label className="text-sm font-semibold">{strings.export_type}<select className={input+' mt-1'} value={exportType} onChange={e=>setExport(e.target.value)}><option value="metrics">{strings.metrics_2}</option><option value="requests">{strings.requests_2}</option></select></label><Link to={'/ops/export'+query({type:exportType})} className={primary} test="metrics-export"><Download size={16}/>{strings.export_csv_2}</Link></div></div>
  <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input className="accent-brand" type="checkbox" checked={sample} data-testid="metrics-sample-toggle" onChange={e=>go('/ops/metrics'+query({includeSample:e.target.checked?'1':''}),true)}/>{strings.include_sample_data}</label>
  <fieldset data-tour="metrics-range" className="flex flex-wrap items-end gap-3 border border-line bg-panel p-4"><legend className="px-1 text-sm font-semibold">{strings.request_date_range_ist}</legend>
    <label className="text-sm font-semibold">{strings.from}<input className={input+' mt-1 block'} type="date" value={start} max={end||undefined} onChange={e=>go('/ops/metrics'+query({from:e.target.value}),true)}/></label>
    <label className="text-sm font-semibold">{strings.to}<input className={input+' mt-1 block'} type="date" value={end} min={start||undefined} onChange={e=>go('/ops/metrics'+query({to:e.target.value}),true)}/></label>
    {(start||end)&&<button type="button" className={secondary} onClick={()=>go('/ops/metrics'+query({from:'',to:''}),true)}>{strings.clear_date_range}</button>}
  </fieldset>
  {sample&&<Notice>{strings.sample_data_is_included_sample_rows}</Notice>}{!v.total&&<Notice>{strings.no_requests_yet_for_this_selection}</Notice>}
  <section aria-label={strings.key_metrics} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{cards.map(({label,value,meta,icon:Icon})=><article key={label} className={card+' !p-4'} data-testid="metrics-card"><div className="mb-3 flex items-start justify-between gap-2"><span className="text-link"><Icon size={19}/></span>{sample&&<Sample/>}</div><h2 className="text-sm font-semibold text-muted">{label}</h2><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-sm text-muted">{meta}</p></article>)}</section>
  {[v.total,v.ttfc.n,v.accept.n,v.receipt.n,v.confirmed].some(n=>n<10)&&<p className="text-sm text-muted">{small}{strings.aggregate_times_and_percentages_are_shown}</p>}
  <Suspense fallback={<div role="status" className="min-h-56 border border-line bg-panel p-4">{strings.loading_charts}</div>}>
    <MetricsCharts trend={v.rows.filter(row=>row.first!=null).sort((a,b)=>a.r.created-b.r.created).map(({r,first})=>({label:localDate(r.created).slice(5,10),detail:`${r.ref} · ${ist(r.created)} IST`,value:Number(first!.toFixed(1))}))}
      status={states.map(status=>({label:labels[status],value:v.rows.filter(({r})=>r.status===status).length})).filter(point=>point.value>0)}
      supplier={v.bySupplier.map(({s,confirmed})=>({label:s.name,value:confirmed}))}/>
  </Suspense>
  <section className={card}><h2 className="text-lg font-semibold">{strings.response_times}</h2><dl className="mt-3 grid gap-3 sm:grid-cols-3">{[['First confirmed offer',v.ttfc],['Buyer acceptance',v.accept],['Buyer receipt',v.receipt]].map(([name,m])=>{const a=m as typeof v.ttfc;return <div key={String(name)} className="bg-hover p-3"><dt className="text-sm text-muted">{String(name)}</dt><dd className="mt-1 font-semibold">{a.n>=10?`${nMin(a.median)} median · n = ${a.n}`:`${a.n} of ${v.total} requests`}</dd></div>})}</dl></section>
  <section className={card+' !p-0'}><h2 className="p-4 text-lg font-semibold">{strings.request_evidence}</h2>{v.rows.length?<DataTable caption={strings.per_request_evidence} rows={v.rows} head={<tr>{['Request','Created (IST)','Status','First offer','Usual time','On time'].map(x=><th key={x} className={th}>{x}</th>)}</tr>} renderRow={({r,first,onTime})=><tr key={r.id} data-testid="metrics-row"><td className={td}><Link to={`/ops/${r.id}`} className="inline-flex min-h-11 items-center font-semibold text-link">{r.ref}</Link> {r.sample&&<Sample/>}</td><td className={td}>{ist(r.created)}</td><td className={td}><Chip status={r.status}/></td><td className={td}>{nMin(first)}</td><td className={td}>{nMin(r.baseline)}</td><td className={td}>{onTime==null?'—':onTime?'Yes':'No'}</td></tr>}/>:<p className="px-4 pb-4 text-sm text-muted">{strings.no_requests_yet}</p>}</section>
  <section className={card+' !p-0'}><h2 className="p-4 text-lg font-semibold">{strings.supplier_performance}</h2>{v.bySupplier.length?<DataTable caption={strings.supplier_performance} rows={v.bySupplier} head={<tr>{['Supplier','Sent','Confirmed','Average response'].map(x=><th key={x} className={th}>{x}</th>)}</tr>} renderRow={({s,sent,confirmed,n,avg})=><tr key={s.id} data-testid="metrics-supplier-row"><td className={td}>{s.name} <Sample/></td><td className={td}>{sent}</td><td className={td}>{confirmed}</td><td className={td}>{n>=10?`${nMin(avg)} (n = ${n})`:`${n} responses`}</td></tr>}/>:<p className="px-4 pb-4 text-sm text-muted">{strings.no_supplier_replies_in_this_selection}</p>}</section>
  <section className={card}><h2 className="text-lg font-semibold">{strings.definitions}</h2><dl className="mt-3 space-y-2 text-sm text-muted">{[['Time to first offer, acceptance and receipt','Elapsed time from request creation to the first confirmation, buyer acceptance or receipt event respectively.'],['Fulfilment','Requests received by the buyer’s needed-by time divided by all requests.'],['Confirmation accuracy','Physical matches divided by all confirmed offers collected. The number physically checked is shown separately.'],['Technical acceptance','Requests marked fitted divided by requests marked received.'],['Supplier response time','Time from request sent to the first supplier response.'],['Usual sourcing time','The time the buyer stated it normally takes to source the same part.']].map(([label,detail])=><div key={label}><dt className="inline font-semibold text-ink">{label}: </dt><dd className="inline">{detail}</dd></div>)}</dl></section></>
}
