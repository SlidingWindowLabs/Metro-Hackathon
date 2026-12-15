export function formatTimelineLabel(
  event: {
    type: string;
    actor: string;
    payload?: Record<string, unknown> | null;
  },
  ctx: { audience: 'buyer' | 'operator'; supplierName?: string | null },
): string | null {
  const payload = event.payload ?? {};
  const supplier = ctx.supplierName?.trim() || 'supplier';

  if (ctx.audience === 'buyer') {
    switch (event.type) {
      case 'REQUEST_CREATED':
        return 'Request received';
      case 'OFFER_REQUESTED':
        return 'We contacted a nearby supplier';
      case 'OFFER_CONFIRMED':
        return 'A supplier confirmed stock';
      case 'OFFER_AMENDED':
        return 'A supplier updated an offer';
      case 'OFFER_ACCEPTED':
        return 'You accepted an offer';
      case 'STATUS_CHANGED':
        if (payload.to === 'READY') return 'Your part is ready or on its way';
        if (payload.to === 'NO_SUPPLY') return 'We could not find stock yet';
        return null;
      case 'RECEIVED':
        return 'You marked the part as received';
      case 'OUTCOME_FITTED':
        return 'You confirmed the part fitted';
      case 'OUTCOME_MISMATCH':
        return 'You reported the part did not fit. We are looking again';
      case 'REQUEST_CANCELLED':
        return 'You cancelled the request';
      case 'OFFER_DECLINED':
      case 'OFFER_STATUS_CHANGED':
      case 'LINK_REISSUED':
      case 'LINK_REVOKED':
      case 'MANUAL_NOTE':
      case 'PHYSICAL_CHECK':
      default:
        return null;
    }
  }

  switch (event.type) {
    case 'REQUEST_CREATED':
      return 'Request created by buyer';
    case 'OFFER_REQUESTED':
      return `Sent to ${supplier}`;
    case 'OFFER_CONFIRMED': {
      const price = payload.price;
      const qty = payload.qty;
      if (price !== undefined && qty !== undefined) {
        return `${supplier} confirmed at ₹${String(price)} for ${String(qty)}`;
      }
      return `${supplier} confirmed`;
    }
    case 'OFFER_AMENDED':
      return `${supplier} amended the offer`;
    case 'OFFER_DECLINED':
      return `${supplier} declined`;
    case 'OFFER_ACCEPTED':
      return `Buyer accepted ${supplier}`;
    case 'OFFER_STATUS_CHANGED':
      return `${supplier} marked ${String(payload.to ?? 'updated')}`;
    case 'STATUS_CHANGED':
      return `Status set to ${String(payload.to ?? 'unknown')} by operator`;
    case 'RECEIVED':
      return 'Buyer received the part';
    case 'OUTCOME_FITTED':
      return 'Part fitted';
    case 'OUTCOME_MISMATCH': {
      const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
      return reason ? `Part did not fit: ${reason}` : 'Part did not fit';
    }
    case 'REQUEST_CANCELLED':
      return event.actor === 'operator' ? 'Operator cancelled' : 'Buyer cancelled';
    case 'LINK_REISSUED':
    case 'LINK_REVOKED':
      return 'Link reissued or revoked';
    case 'MANUAL_NOTE':
      return `Note: ${String(payload.text ?? '')}`;
    case 'PHYSICAL_CHECK':
      return payload.matches === true
        ? 'Physical check: matches'
        : 'Physical check: does not match';
    default:
      return event.type;
  }
}
