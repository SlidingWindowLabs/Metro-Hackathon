export const STRINGS = {
  common: {
    brand: 'Missing Spare Part',
    opsBrand: 'Missing Part Ops',
    demoBanner: 'Demo: sample data may be shown. No payments are taken.',
    sample: 'SAMPLE',
    tryAgain: 'Try again',
    refresh: 'Refresh',
    copyLink: 'Copy link',
    copied: 'Link copied',
    cancel: 'Cancel',
    close: 'Close',
    signOut: 'Sign out',
  },
  home: {
    title: 'Need a spare part urgently?',
    subtitle:
      'Tell us what stopped your line. We check nearby dealers and repair shops for confirmed stock with photos, and you choose an offer.',
    cta: 'Request a part',
    operatorLink: 'Operator sign in',
    disclaimer:
      'This is a demo. No payments are taken through this app. The supplier is the seller of record and supplier warranty terms apply.',
  },
  newRequest: {
    title: 'Request an urgent part',
    partNumberHint:
      'Copy it exactly as printed, including any letters after the number. Either a part number or a photo is required.',
    photoHint:
      'A clear photo of the part or its label helps suppliers confirm the exact match.',
    consent:
      'I agree to my details being stored for this demo. Suppliers see only the part and your area.',
    submit: 'Send request',
    submitting: 'Sending...',
    blocked:
      'We cannot help with safety-critical parts in this demo. Please contact your usual supplier or call us.',
    rateLimited:
      'Too many requests from this device. Try again later or call us.',
  },
  buyer: {
    saveLinkTitle: 'Save this link',
    saveLinkBody: 'It is the only way back to this page.',
    waiting:
      'We are contacting nearby suppliers. This page updates by itself.',
    acceptTitle: 'Accept this offer?',
    acceptBody:
      'Our team will message you the pickup details on WhatsApp.',
    received: 'I have received the part',
    fitQuestion: 'Did it fit?',
    fitYes: 'Yes, it fitted',
    fitNo: 'No, it did not fit',
    fitDone: 'Done. The part fitted. Thank you.',
    mismatchBanner:
      'We are looking for another part. Offers reappear as they arrive.',
    noSupply: 'We could not find stock yet. Our team will contact you.',
    cancelled: 'This request was cancelled.',
    invalidLinkTitle: 'This link is not valid',
    invalidLinkBody:
      'Check that you copied the whole link. If our team sent it to you, ask them for a new one.',
  },
  supplier: {
    have: 'I have it',
    decline: 'I do not have it',
    photoHint: 'Photograph the actual item and its label',
    thanks: 'Thank you. We will tell you if the buyer chooses your offer.',
    declinedThanks: 'Thank you for letting us know.',
    expiredTitle: 'This link has expired',
    expiredBody:
      'If you still want to respond, ask our team for a new link.',
    closedTitle: 'This request is closed',
    closedBody: 'Thank you for your time.',
  },
  ops: {
    empty: 'No open requests',
    linksOnce:
      'These links are shown once. If you close this page, reissue them from the offers table.',
  },
  metrics: {
    smallN: 'Too few requests for a percentage. Counts only where n < 10.',
  },
} as const;
