import { driver, type PopoverDOM } from 'driver.js'
import 'driver.js/dist/driver.css'
import './tour.css'
import { availableSteps, type Tour } from './lib/tour-state'
import { opsSteps, requestSteps } from './tour-steps'
import { tourStrings } from './strings'

export function startTour(tour:Tour, trigger:HTMLElement, finished:()=>void) {
  const steps=availableSteps<{target:string;title:string;description:string}>(tour==='request'?requestSteps:opsSteps,selector=>{
    const target=document.querySelector(selector)
    return !!target?.getClientRects().length
  })
  if(!steps.length){finished();return}
  const root=document.getElementById('root')
  let popover:PopoverDOM|undefined
  const onKeys=(event:KeyboardEvent)=>{
    if(event.key==='Escape'){
      event.preventDefault()
      event.stopImmediatePropagation()
      instance.destroy()
    }
    if(event.key!=='Tab'||!popover)return
    const buttons=Array.from(popover.wrapper.querySelectorAll<HTMLButtonElement>('button')).filter(b=>!b.disabled&&b.getClientRects().length)
    const i=buttons.indexOf(document.activeElement as HTMLButtonElement)
    event.preventDefault()
    if(buttons.length)buttons[((i<0?(event.shiftKey?buttons.length-1:0):i+(event.shiftKey?-1:1))+buttons.length)%buttons.length].focus()
  }
  const instance=driver({
    animate:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    allowKeyboardControl:false, disableActiveInteraction:true, overlayClickBehavior:'close',
    stageRadius:0, stagePadding:5, showProgress:true, popoverClass:'industrial-tour',
    nextBtnText:tourStrings.next, prevBtnText:tourStrings.back, doneBtnText:tourStrings.done,
    progressText:tourStrings.progress,
    steps:steps.map(({target,title,description})=>({element:target,popover:{title,description}})),
    onPopoverRender:current=>{
      popover=current
      current.wrapper.setAttribute('role','dialog')
      current.wrapper.setAttribute('aria-modal','true')
      current.title.id='tour-step-heading'
      current.description.id='tour-step-content'
      current.wrapper.setAttribute('aria-labelledby',current.title.id)
      current.wrapper.setAttribute('aria-describedby',current.description.id)
      current.closeButton.setAttribute('aria-label',tourStrings.close)
    },
    onPopoverPositioned:current=>{
      if(root&&!root.contains(current.wrapper)) root.inert=true
      current.title.tabIndex=-1
      current.title.focus({preventScroll:true})
    },
    onDestroyed:()=>{
      if(root)root.inert=false
      document.removeEventListener('keydown',onKeys,true)
      if(trigger.isConnected)trigger.focus({preventScroll:true})
      finished()
    },
  })
  document.addEventListener('keydown',onKeys,true)
  instance.drive()
  return ()=>instance.destroy()
}
