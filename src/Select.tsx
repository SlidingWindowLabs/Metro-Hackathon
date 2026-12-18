import { useId } from 'react'
import * as Select from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'

export default function SelectField({name,label,value,set,options,placeholder,error,test,required}:{
  name:string; label:string; value:string; set:(v:string)=>void; options:readonly string[];
  placeholder:string; error?:string; test?:string; required?:boolean
}) {
  const id = useId()
  return <div className="min-w-0 space-y-1.5">
    <label htmlFor={id} className="block text-sm font-semibold">{label}{required&&' *'}</label>
    <Select.Root value={value} onValueChange={set}>
      <Select.Trigger id={id} data-field={name} data-testid={test} aria-required={required}
        aria-invalid={!!error} aria-describedby={error?`${id}-error`:undefined}
        className="flex min-h-11 w-full items-center justify-between gap-3 border border-line bg-raised px-3 py-2 text-left">
        <Select.Value placeholder={placeholder}/><Select.Icon><ChevronDown size={16}/></Select.Icon>
      </Select.Trigger>
      <Select.Portal><Select.Content position="popper" sideOffset={4} className="z-40 max-h-[var(--radix-select-content-available-height)] w-[var(--radix-select-trigger-width)] overflow-y-auto border border-line bg-raised text-ink">
        <Select.Viewport>{options.map(option=><Select.Item key={option} value={option}
          className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm outline-none data-highlighted:bg-brand data-highlighted:text-on-signal">
          <Select.ItemText>{option}</Select.ItemText><Select.ItemIndicator><Check size={16}/></Select.ItemIndicator>
        </Select.Item>)}</Select.Viewport>
      </Select.Content></Select.Portal>
    </Select.Root>
    <input type="hidden" name={name} value={value}/>
    {error&&<p id={`${id}-error`} className="text-sm text-danger-text">{error}</p>}
  </div>
}
