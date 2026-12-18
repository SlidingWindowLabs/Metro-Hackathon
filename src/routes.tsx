import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createBrowserRouter, Outlet, replace, ScrollRestoration, useLocation, useNavigate, useParams, type LoaderFunctionArgs } from 'react-router'
import { strings } from './strings'
import { snapshot, subscribe } from './lib/demo'
import { Banner, ErrorBoundary, MessagePage, navContext } from './ui'

const Home=lazy(()=>import('./Home'))
const NewRequest=lazy(()=>import('./NewRequest').then(m=>({default:m.NewRequest})))
const BuyerPage=lazy(()=>import('./PublicPages').then(m=>({default:m.BuyerPage})))
const SupplierPage=lazy(()=>import('./SupplierPage').then(m=>({default:m.SupplierPage})))
const Login=lazy(()=>import('./OpsPages').then(m=>({default:m.Login})))
const OpsShell=lazy(()=>import('./OpsPages').then(m=>({default:m.OpsShell})))
const Queue=lazy(()=>import('./OpsPages').then(m=>({default:m.Queue})))
const Workspace=lazy(()=>import('./OpsPages').then(m=>({default:m.Workspace})))
const Metrics=lazy(()=>import('./Metrics').then(m=>({default:m.Metrics})))
const authKey='missing-part-demo-operator'

function guard({request}:LoaderFunctionArgs) {
  if(sessionStorage.getItem(authKey)==='yes')return null
  const {pathname,search}=new URL(request.url)
  return replace(`/ops/login?next=${encodeURIComponent(pathname+search)}`)
}

function Missing() {
  return <MessagePage title={strings.page_not_found} body={strings.the_page_you_wanted_does_not} home/>
}

function Loading() {
  return <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 p-5">
    <p role="status" className="mb-4 text-sm text-muted">{strings.loading}</p>
    <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
      <div className="h-8 w-1/3 border border-line bg-panel"/>
      <div className="h-28 border border-line bg-panel"/>
      <div className="h-28 border border-line bg-panel"/>
    </div>
  </main>
}

function Frame() {
  const navigate=useNavigate(),{pathname,search}=useLocation(),[announcement,setAnnouncement]=useState('')
  const go=useCallback((url:string,replace=false)=>{
    if(url===pathname+search)return
    void navigate(url,{replace,preventScrollReset:url.split('?')[0]===pathname})
  },[navigate,pathname,search])
  useEffect(()=>{
    document.documentElement.lang='en-IN'
    const focusHeading=()=>{
      const main=document.getElementById('main-content')
      const heading=main?.querySelector('h1')
      if(!heading)return false
      const title=heading.textContent?.trim()
      document.title=pathname==='/'||!title?strings.productTitle:`${title} | ${strings.productTitle}`
      heading.tabIndex=-1
      heading.focus({preventScroll:true})
      setAnnouncement(document.title)
      return true
    }
    if(focusHeading())return
    const observer=new MutationObserver(()=>{if(focusHeading())observer.disconnect()})
    observer.observe(document.body,{childList:true,subtree:true})
    return ()=>observer.disconnect()
  },[pathname])
  return <div className="flex min-h-dvh flex-col">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-raised focus:px-4 focus:py-3 focus:text-link">{strings.skip_to_content}</a>
    <Banner/>
    <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    <navContext.Provider value={go}>
      <ErrorBoundary key={pathname}><Suspense fallback={<Loading/>}><Outlet/></Suspense></ErrorBoundary>
    </navContext.Provider>
    <ScrollRestoration getKey={loc=>loc.pathname}/>
  </div>
}

function BuyerRoute() {
  const {token}=useParams(), {search}=useLocation(), records=useSyncExternalStore(subscribe,snapshot)
  return <BuyerPage key={token} r={records.find(r=>r.token&&r.token===token)} search={search}/>
}
function SupplierRoute() {
  const {token}=useParams(), records=useSyncExternalStore(subscribe,snapshot)
  const r=records.find(r=>r.offers.some(o=>o.token&&o.token===token))
  return <SupplierPage key={token} r={r} o={r?.offers.find(o=>o.token&&o.token===token)}/>
}
function OperatorLogin() {
  const {search}=useLocation()
  return <Login search={search} signIn={()=>sessionStorage.setItem(authKey,'yes')}/>
}
function OpsLayout() {
  const {pathname}=useLocation(),navigate=useNavigate()
  return <OpsShell path={pathname} signOut={()=>{sessionStorage.removeItem(authKey);void navigate('/ops/login',{replace:true})}}>
    <Suspense fallback={<div role="status" className="h-32 border border-line bg-panel p-5">{strings.loading}</div>}><Outlet/></Suspense>
  </OpsShell>
}
function QueueRoute() {
  const records=useSyncExternalStore(subscribe,snapshot),{search}=useLocation()
  return <Queue records={records} search={search}/>
}
function MetricsRoute() {
  const records=useSyncExternalStore(subscribe,snapshot),{pathname,search}=useLocation()
  return <Metrics key={pathname} records={records} search={search} exportPage={pathname==='/ops/export'}/>
}
function WorkspaceRoute() {
  const records=useSyncExternalStore(subscribe,snapshot),{id}=useParams()
  const record=records.find(r=>r.id===id)
  return record?<Workspace key={id} r={record}/>:<Missing/>
}

export const router=createBrowserRouter([{
  Component:Frame, HydrateFallback:Loading, children:[
    {index:true,Component:Home},
    {path:'new',Component:NewRequest},
    {path:'r/*', children:[{path:':token',Component:BuyerRoute},{path:'*',Component:BuyerRoute}]},
    {path:'s/*', children:[{path:':token',Component:SupplierRoute},{path:'*',Component:SupplierRoute}]},
    {path:'ops/login',Component:OperatorLogin},
    {path:'ops',loader:guard,Component:OpsLayout,children:[
      {index:true,Component:QueueRoute},{path:'metrics',Component:MetricsRoute},{path:'export',Component:MetricsRoute},
      {path:':id',Component:WorkspaceRoute},{path:'*',Component:Missing},
    ]},
    {path:'*',Component:Missing},
  ],
}])
