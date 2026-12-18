import { z } from 'zod'

import { categories, urgencies, blockedMessage, isBlocked, fromIST } from './presentation'
export * from './presentation'

const range = (min: number, max: number, message: string) => z.coerce.number().int(message).min(min,message).max(max,message)
const text = (min: number, max: number, message: string) => z.string().trim().min(min,message).max(max,message)
const code = /^[a-zA-Z0-9 ./-]{1,60}$/
const date = (min: number, message: string) => z.string().refine(v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && fromIST(v) >= Date.now()+min && fromIST(v) <= Date.now()+30*86400000,message).transform(fromIST)
export const requestSchema = z.object({
  idempotencyKey:z.uuid(), website:z.literal(''),
  partNumber:z.string().trim().refine(v=>!v || code.test(v),'Copy the part number exactly as printed.'),
  manufacturer:text(0,60,'Keep the brand name under 60 characters.'),
  partText:text(3,300,'Describe the part in a few words.'),
  category:z.enum(categories,{error:'Choose a category.'}),
  photo:z.string(), quantity:range(1,10000,'Enter a whole quantity from 1 to 10,000.'),
  neededByLocal:date(900000,'Choose a time between 15 minutes and 30 days from now.'),
  urgency:z.enum(urgencies,{error:'Choose how urgent this is.'}),
  baselineMinutes:z.union([z.literal('').transform(()=>undefined),range(0,10080,'Enter minutes (0–10,080), or leave this blank.')]),
  plantName:text(2,120,'Enter your plant or company name.'),
  contactName:text(2,80,'Enter your name.'),
  phone:z.string().transform(v=>v.replace(/[ +\-]/g,'')).refine(v=>/^(91)?[6-9]\d{9}$/.test(v),'Enter a 10-digit Indian mobile number.').transform(v=>v.length===10?'91'+v:v),
  area:text(2,80,'Enter your area, for example Bhosari.'),
  machineRef:text(0,80,'Keep this under 80 characters.'),
  consent:z.literal('on',{error:'Tick to continue.'}),
}).superRefine((v,ctx)=>{
  if(!v.partNumber&&!v.photo)ctx.addIssue({code:'custom',path:['partNumber'],message:'Enter the part number as printed, or add a photo.'})
  if(isBlocked(`${v.partText} ${v.manufacturer} ${v.machineRef}`))ctx.addIssue({code:'custom',path:['partText'],message:blockedMessage})
})
export const responseSchema = z.object({
  idempotencyKey:z.uuid(),
  condition:z.enum(['new_sealed','new_open'],{error:'Choose the condition.'}),
  partNumberConfirmed:z.string().trim().regex(code,'Enter the part number printed on the item.'),
  quantityAvailable:range(1,100000,'Enter how many you can supply (1–100,000).'),
  unitPriceInr:z.string().trim().regex(/^\d+(\.\d{1,2})?$/,'Enter a price with at most two decimals.').transform(Number).refine(n=>n>0&&n<=10000000,'Enter a price between Rs 0.01 and Rs 1,00,00,000.'),
  readyByLocal:date(0,'Choose a ready time between now and 30 days from now.'),
  deliveryMode:z.enum(['pickup','delivery'],{error:'Choose pickup or delivery.'}),
  photo:z.string().min(1,'Add a photo of the actual item.'),
  notes:text(0,300,'Keep notes under 300 characters.'),
})
export const mismatchSchema = text(5,300,'Tell us briefly what was wrong (5–300 characters).')
