import { strings } from './strings'
import { type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { X } from 'lucide-react'

const overlay = 'fixed inset-0 z-50 bg-on-yellow/65'
const panel = 'fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto border border-line bg-raised p-5 text-ink sm:p-6'
const button = 'inline-flex min-h-11 min-w-11 items-center justify-center border border-line bg-panel px-3 text-sm font-semibold hover:bg-hover'

type Base = {title:string; close:()=>void; trigger:HTMLElement|null}
const restore = (trigger:HTMLElement|null) => (event:Event) => {
  event.preventDefault()
  if (trigger?.isConnected && !trigger.matches(':disabled')) trigger.focus()
  else document.getElementById('main-content')?.focus()
}

export function Modal({title, children, close, trigger}:Base & {children:ReactNode}) {
  return <Dialog.Root open onOpenChange={open=>{if(!open) close()}}>
    <Dialog.Portal>
      <Dialog.Overlay className={overlay}/>
      <Dialog.Content className={panel} aria-describedby={undefined} onCloseAutoFocus={restore(trigger)}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <Dialog.Title className="font-display text-xl">{title}</Dialog.Title>
          <Dialog.Close className={button} aria-label={strings.close_dialog}><X size={18}/></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export function Confirm({title, body, label, close, run, test, trigger}:Base & {
  body:ReactNode; label:string; run:()=>boolean; test?:string
}) {
  return <AlertDialog.Root open onOpenChange={open=>{if(!open) close()}}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className={overlay}/>
      <AlertDialog.Content className={panel} onCloseAutoFocus={restore(trigger)}>
        <AlertDialog.Title className="font-display text-xl">{title}</AlertDialog.Title>
        <AlertDialog.Description className="mt-3 text-sm text-muted">{body}</AlertDialog.Description>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <AlertDialog.Cancel className={button}>{strings.go_back}</AlertDialog.Cancel>
          <AlertDialog.Action className="min-h-11 bg-brand px-4 text-sm font-semibold text-on-signal" data-testid={test} onClick={()=>{run()}}>{label}</AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
}
