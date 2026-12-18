import { Clock3 } from 'lucide-react'
import { ist } from './lib/presentation'
import type { Request } from './lib/demo'
export default function Part({r}:{r:Request}){return <><p className="mt-2 text-base font-semibold break-words">{r.quantity} × {r.manufacturer} <span className="font-mono">{r.partNumber}</span></p><p className="mt-1 text-sm break-words text-muted">{r.partText}</p><p className="mt-2 flex gap-2 text-sm text-muted"><Clock3 className="shrink-0" size={16}/>{strings.needed_by_2}{ist(r.needed)}{strings.ist}</p></>}
