export const categories = ['Bearings', 'Belts and pulleys', 'Pneumatic fittings and tubing', 'Contactors and relays', 'Motors and gearbox parts', 'Other (not safety equipment)'] as const
export const urgencies = ['now', 'today', 'this_week'] as const
export const states = ['NEW','SOURCING','OFFER_RECEIVED','ACCEPTED','READY','RECEIVED','CLOSED_FITTED','CLOSED_MISMATCH','NO_SUPPLY','CANCELLED'] as const
export type Status = typeof states[number]
export type Urgency = typeof urgencies[number]
export type OfferStatus = 'requested' | 'confirmed' | 'declined' | 'no_reply' | 'accepted' | 'not_selected' | 'withdrawn'
export const labels: Record<Status, string> = {NEW:'New', SOURCING:'Sourcing', OFFER_RECEIVED:'Offer ready', ACCEPTED:'Accepted', READY:'Ready', RECEIVED:'Received', CLOSED_FITTED:'Fitted', CLOSED_MISMATCH:'Mismatch', NO_SUPPLY:'No supply', CANCELLED:'Cancelled'}
export const buyerLabels: Record<Status, string> = {NEW:'Request received', SOURCING:'Finding your part', OFFER_RECEIVED:'Offer ready', ACCEPTED:'Offer accepted', READY:'On its way or ready', RECEIVED:'Received', CLOSED_FITTED:'Done, part fitted', CLOSED_MISMATCH:'Closed, part did not fit', NO_SUPPLY:'No stock found', CANCELLED:'Cancelled'}
export const offerLabels: Record<OfferStatus, string> = {requested:'Waiting', confirmed:'Confirmed', declined:'Declined', no_reply:'No reply', accepted:'Accepted', not_selected:'Not selected', withdrawn:'Withdrawn'}
export const urgencyLabel: Record<Urgency,string> = {now:'Now', today:'Today', this_week:'This week'}
export const distances = ['Unknown', 'Under 5 km', '5–15 km', 'Over 15 km'] as const
export const blockedMessage = 'We cannot help with safety-critical parts in this demo. Please contact your usual supplier or call us.'
export const isBlocked = (value: string) => /\b(pressure[- ]relief|relief valve|safety valve|brakes?|hoists?|cranes?|lifting|slings?|interlocks?|light curtain|emergency[- ]stop|fire|gas detector|certified electrical protection)\b/i.test(value)
export const localDate = (time: number) => new Date(time + 330 * 60000).toISOString().slice(0,16)
export const fromIST = (value: string) => Date.parse(`${value}:00+05:30`)
export const ist = (time: number) => new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true}).format(time)
export const money = (price: number) => 'Rs ' + new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(price)
