import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { useForm } from 'react-hook-form'
import type { FormEvent } from 'react'
import type { ZodType } from 'zod'

// Keep native form controls and file inputs as the source of field values; the
// resolver receives the same strings and metadata as the original schemas.
export function useSchemaForm<T extends Record<string, unknown>>(schema:ZodType<T, Record<string, unknown>>) {
  const form = useForm({resolver:standardSchemaResolver(schema), shouldFocusError:false})
  function submit(event:FormEvent<HTMLFormElement>, values:Record<string,unknown>,
    valid:(result:T)=>void, invalid:(errors:{path:PropertyKey[];message:string}[],element:HTMLFormElement)=>void) {
    const element = event.currentTarget
    form.reset(values)
    void form.handleSubmit(valid, errors=>invalid(Object.entries(errors).flatMap(([key,error])=>
      typeof error?.message==='string'?[{path:[key],message:error.message}]:[]),element))(event)
  }
  return submit
}
