import { useEffect } from 'react'
import { Toaster, toast } from 'sonner'

export default function Toasts() {
  useEffect(()=>{toast('Link copied',{id:'link-copied'})},[])
  return <Toaster toastOptions={{style:{background:'var(--color-raised)',color:'var(--color-ink)',border:'1px solid var(--color-line)',borderRadius:0,boxShadow:'none'}}}/>
}
