import { DayPicker } from 'react-day-picker'

const date = (value:string) => new Date(`${value}T12:00:00`)
const ymd = (d:Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`

export default function Calendar({value,min,max,onChange}:{value:string;min:string;max:string;onChange:(v:string)=>void}) {
  const selected = value ? date(value.slice(0,10)) : undefined
  return <DayPicker mode="single" autoFocus selected={selected} defaultMonth={selected??date(min)}
    startMonth={date(min)} endMonth={date(max)} disabled={[{before:date(min)},{after:date(max)}]}
    onSelect={d=>{if(d) onChange(ymd(d))}}
    classNames={{
      root:'max-w-full overflow-x-auto border border-line bg-raised p-2 text-sm',
      months:'relative w-max', month_caption:'flex min-h-11 items-center justify-center font-semibold',
      nav:'absolute inset-x-0 top-0 flex justify-between',
      button_previous:'grid size-11 place-items-center disabled:opacity-40',
      button_next:'grid size-11 place-items-center disabled:opacity-40', chevron:'size-4 fill-current',
      weekday:'text-center text-muted', day:'text-center', day_button:'size-11 hover:bg-hover',
      selected:'bg-brand text-on-signal [&>button:hover]:bg-brand-dark', disabled:'text-muted line-through',
      today:'font-bold underline', outside:'invisible',
    }}/>
}
