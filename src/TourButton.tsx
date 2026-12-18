import { useEffect, useRef, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { offerTour, rememberTour, type Tour } from './lib/tour-state'
import { tourStrings } from './strings'

export default function TourButton({tour,prompt=true}:{tour:Tour;prompt?:boolean}) {
  const [show,setShow]=useState(()=>prompt&&offerTour(localStorage,tour))
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  const cleanup=useRef<(()=>void)|undefined>(undefined)
  const cancel=useRef(false)
  useEffect(()=>{
    cancel.current=false
    if(show)rememberTour(localStorage,tour,'seen')
    return ()=>{cancel.current=true;cleanup.current?.()}
  },[tour])

  async function start(){
    if(busy||!trigger.current)return
    const opener=trigger.current
    opener.focus()
    setShow(false);setFailed(false);setBusy(true)
    rememberTour(localStorage,tour,'started')
    try {
      const {startTour}=await import('./start-tour')
      if(!cancel.current)cleanup.current=startTour(tour,opener,()=>{if(!cancel.current)setBusy(false)})
    } catch {
      if(!cancel.current){setBusy(false);setFailed(true)}
    }
  }
  return <div className="min-w-0">
    <button type="button" ref={trigger} aria-busy={busy} onClick={()=>void start()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link hover:underline">
      <CircleHelp size={17}/> {tourStrings.take}
    </button>
    {show&&<aside aria-label={tourStrings.take} className="max-w-xs border border-line bg-panel px-3 py-2 text-sm text-ink">
      <p>{tourStrings.prompt}</p>
      <button type="button" className="min-h-11 font-semibold text-link hover:underline" onClick={()=>{rememberTour(localStorage,tour,'dismissed');setShow(false);trigger.current?.focus()}}>{tourStrings.dismiss}</button>
    </aside>}
    {failed&&<p role="status" className="text-sm text-danger-text">{tourStrings.failed}</p>}
  </div>
}
