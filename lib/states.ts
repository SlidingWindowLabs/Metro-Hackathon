import type { EventActor, RequestStatus } from '@/lib/contracts';

export type RequestTransition = {
  from: RequestStatus;
  to: RequestStatus;
  actor: Extract<EventActor, 'buyer' | 'operator' | 'system'>;
};

export const REQUEST_TRANSITIONS: readonly RequestTransition[] = [
  { from: 'NEW', to: 'SOURCING', actor: 'operator' },
  { from: 'NEW', to: 'NO_SUPPLY', actor: 'operator' },
  { from: 'NEW', to: 'CANCELLED', actor: 'buyer' },
  { from: 'SOURCING', to: 'OFFER_RECEIVED', actor: 'system' },
  { from: 'SOURCING', to: 'NO_SUPPLY', actor: 'operator' },
  { from: 'SOURCING', to: 'CANCELLED', actor: 'buyer' },
  { from: 'OFFER_RECEIVED', to: 'ACCEPTED', actor: 'buyer' },
  { from: 'OFFER_RECEIVED', to: 'SOURCING', actor: 'system' },
  { from: 'OFFER_RECEIVED', to: 'SOURCING', actor: 'operator' },
  { from: 'OFFER_RECEIVED', to: 'CANCELLED', actor: 'buyer' },
  { from: 'ACCEPTED', to: 'READY', actor: 'operator' },
  { from: 'ACCEPTED', to: 'RECEIVED', actor: 'buyer' },
  { from: 'ACCEPTED', to: 'CANCELLED', actor: 'operator' },
  { from: 'READY', to: 'RECEIVED', actor: 'buyer' },
  { from: 'READY', to: 'CANCELLED', actor: 'operator' },
  { from: 'RECEIVED', to: 'CLOSED_FITTED', actor: 'buyer' },
  { from: 'RECEIVED', to: 'SOURCING', actor: 'buyer' },
  { from: 'RECEIVED', to: 'CLOSED_MISMATCH', actor: 'operator' },
  { from: 'RECEIVED', to: 'CANCELLED', actor: 'operator' },
  { from: 'NO_SUPPLY', to: 'SOURCING', actor: 'operator' },
  { from: 'NO_SUPPLY', to: 'CANCELLED', actor: 'operator' },
  { from: 'CLOSED_MISMATCH', to: 'SOURCING', actor: 'operator' },
];

export function getAllowedNextForOperator(
  currentStatus: RequestStatus,
  hasAcceptedOffer: boolean,
): RequestStatus[] {
  const allowed: RequestStatus[] = [];

  for (const t of REQUEST_TRANSITIONS) {
    if (t.from !== currentStatus) continue;
    if (t.actor !== 'operator' && t.actor !== 'buyer') continue;
    if (t.to === 'ACCEPTED' || t.to === 'OFFER_RECEIVED') continue;
    if (currentStatus === 'RECEIVED' && t.to === 'SOURCING') continue;
    if (t.to === 'READY' && !hasAcceptedOffer) continue;
    if (!allowed.includes(t.to)) {
      allowed.push(t.to);
    }
  }

  return allowed;
}
