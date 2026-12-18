export type Tour = 'request' | 'ops'
export const tourKey = (tour:Tour) => `missing-part-tour-${tour}-v1`
type Storage = Pick<globalThis.Storage,'getItem'|'setItem'>

export function offerTour(storage:Storage,tour:Tour) {
  try { return storage.getItem(tourKey(tour))===null } catch { return false }
}

export function rememberTour(storage:Storage,tour:Tour,state:'seen'|'dismissed'|'started') {
  try { storage.setItem(tourKey(tour),state) } catch { /* a blocked store must not prevent manual tours */ }
}

export function availableSteps<T extends {target:string}>(steps:T[], exists:(selector:string)=>boolean) {
  return steps.filter(step=>exists(step.target))
}
