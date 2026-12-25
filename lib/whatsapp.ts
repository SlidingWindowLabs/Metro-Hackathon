export function toIndianWaDigits(phone: string | null | undefined): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

export function waLink(phoneDigits: string, text: string): string {
  const normalized = toIndianWaDigits(phoneDigits);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function buildSupplierRequestMessage(params: {
  area: string;
  partLabel: string;
  quantity: number;
  neededBy: string;
  supplierUrl: string;
}): string {
  return `Urgent part needed near ${params.area}: ${params.partLabel}, quantity ${params.quantity}, needed by ${params.neededBy}. Please reply on this link with stock, price and a photo of the item: ${params.supplierUrl}`;
}

export function buildEmergencySupplierRequestMessage(params: {
  area: string;
  partLabel: string;
  quantity: number;
  neededBy: string;
  priority?: string;
  supplierUrl: string;
}): string {
  const prio = params.priority ? ` (${params.priority.toUpperCase()})` : '';
  return `[NIGHTSHIFT EMERGENCY${prio}] Urgent breakdown part near ${params.area}: ${params.partLabel}, qty ${params.quantity}, deadline ${params.neededBy}. Confirm live stock, unit price, any emergency surcharge, and ready-by time here: ${params.supplierUrl}`;
}

export function buildOfferReadyMessage(params: {
  partLabel: string;
  priceInr: number;
  readyBy: string;
  buyerUrl?: string;
}): string {
  const base = `We have a confirmed offer for ${params.partLabel}: Rs ${params.priceInr.toLocaleString('en-IN')} each, ready by ${params.readyBy}. Open your request page to review and accept.`;
  return params.buyerUrl ? `${base} ${params.buyerUrl}` : base;
}

export function buildPickupDetailsMessage(params: {
  supplierName: string;
  supplierArea: string;
  readyBy: string;
  extra?: string;
}): string {
  const suffix = params.extra?.trim() ? ` ${params.extra.trim()}` : '';
  return `Your part from ${params.supplierName}, ${params.supplierArea} is ready by ${params.readyBy}.${suffix}`;
}

export function buildRequestClosedMessage(partLabel: string): string {
  return `The request for ${partLabel} is now closed. Thank you for responding.`;
}
