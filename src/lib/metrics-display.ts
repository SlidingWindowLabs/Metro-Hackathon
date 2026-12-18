export const percentage = (part:number, denominator:number, requests=denominator) =>
  denominator>=10 && requests>=10 ? `${Math.round(part/denominator*100)}%` : ''

export function withinDate(day:string, start:string, end:string) {
  return (!start||day>=start)&&(!end||day<=end)
}
