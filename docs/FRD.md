# Frontend Page Specification: The Missing Spare Part

*Version 0.1 | December 2026 | Companion to the PRD v0.1 and the SDD Spec and Technical Implementation Plan v0.1 | Audience: the frontend builder, and AI coding agents working under the SDD workflow. Stack: Next.js 16.4 (App Router), React 19, Tailwind CSS, Supabase.*

## 1. Purpose, scope and conventions

This document specifies every screen of the demo: what it shows, how it behaves, what data it consumes, and the exact contract with the server. A builder can build every page against mocked responses before the backend exists (section 9).

**In scope:** 8 pages (home, request form, buyer tracking, supplier confirmation, operator sign-in, queue, request workspace, metrics), the error and not-found pages, and the shared design system.

**Out of scope:** backend implementation (SDD spec sections 6 and 7), Hindi or Marathi copy (the structure is ready, the strings are not), dark mode, native apps.

**Conventions**

- Requirement IDs are FE-\<area>-\<nn>. Areas: G global, H home, N new request, R buyer tracking, S supplier, L login, O queue, D workspace, M metrics. Each traces to an FR, NFR or AC in the SDD spec.
- Priority: P0 must ship in the demo, P1 ships if time allows, P2 later.
- View model means the JSON the server hands to a page. Contracts use ISO 8601 timestamps in UTC. The UI always displays Indian Standard Time (Asia/Kolkata).
- Wireframes are low fidelity. They fix structure and order, not pixels.

**Clarifications and additions to the SDD spec**

| # | Clarification | Why |
| --- | --- | --- |
| 1 | A simple home page at / is added | The demo needs an entry point and a place for the disclaimer |
| 2 | Before acceptance the buyer sees each supplier as an area-level label (for example Dealer, Bhosari). After acceptance the page shows the supplier name and area. Pickup details come from the operator over WhatsApp, and the supplier phone number is never shown to the buyer | Keeps the operator in the loop for the concierge test and protects suppliers from being bypassed in the demo |
| 3 | A supplier may offer less than the requested quantity (1 or more). The buyer card shows Partial: 1 of 2 | The schema allows any positive quantity |
| 4 | Offer links expire 24 hours after sending by default. The backend sets expires\_at and the page displays it | The SDD spec requires an expiry but gives no default |
| 5 | After the first visit following submission, the buyer sees a Save this link panel | The token is shown once and the URL is the only way back |

The frontend also needs three small backend additions, listed in section 10.

## 2. Sitemap and journeys

### 2.1 Sitemap

| Route | Actor | Purpose | Access | Priority |
| --- | --- | --- | --- | --- |
| / | Anyone | Explain the service, entry points | Public | P0 |
| /new | Buyer | Raise an urgent part request | Public, rate limited | P0 |
| /r/\[token\] | Buyer | Track, accept an offer, close the loop | Token | P0 |
| /s/\[token\] | Supplier | Confirm stock | Token | P0 |
| /ops/login | Operator | Sign in | Public | P0 |
| /ops | Operator | Live queue | Operator | P0 |
| /ops/\[id\] | Operator | Sourcing workspace for one request | Operator | P0 |
| /ops/metrics | Operator | Evidence and metrics | Operator | P0 |
| /ops/export | Operator | CSV download (Route Handler, no page) | Operator | P1 |
| not-found, error | All | Generic failure pages | Public | P0 |

### 2.2 Journeys

**Buyer.** Home, request form, submit, tracking page with Save this link, offers appear, accept, wait for the pickup message on WhatsApp, mark received, answer Did it fit.

**Supplier.** Opens the WhatsApp message, taps the link, sees the part, taps I have it or I do not have it, fills the form and photographs the item, sends, can edit the reply until the buyer chooses.

**Operator.** Signs in, sees the new request appear in the queue, opens the workspace, picks up to 5 suppliers, creates links, taps Open WhatsApp for each, enters phone-only confirmations as manual offers, watches offers arrive, messages the buyer, logs the physical check on pickup, closes the loop, reviews the metrics.

### 2.3 Navigation rules

- Buyer and supplier pages have no site navigation. The only way in is the link.
- After a successful submission the form page is replaced in history, so Back does not return to a filled form.
- Operator pages share a top bar with Queue, Metrics, the signed-in email, and Sign out. Unauthenticated access redirects to /ops/login with a safe next parameter (only paths beginning /ops are accepted).
- Unknown, revoked and malformed tokens all show the same generic page, so tokens cannot be probed.

## 3. Global requirements

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-G-01 | P0 | Public pages work at 360 x 640 with no horizontal scroll. Operator pages are designed for 1024 px and above and remain usable at 768 px | NFR-001 |
| FE-G-02 | P0 | Times display in IST in the form 14 Dec, 4:30 pm using Intl.DateTimeFormat with the en-IN locale and timeZone Asia/Kolkata. Queue ages display relative (12 min), with the absolute time in a title attribute | NFR-006 |
| FE-G-03 | P0 | Money displays with Intl.NumberFormat en-IN, INR, for example Rs 1,240.00. Prices are per piece, and totals are shown beside them | FR-044 |
| FE-G-04 | P0 | All visible text comes from src/lib/strings.ts | NFR-008 |
| FE-G-05 | P0 | Every form has visible labels, inline errors tied with aria-describedby, focus moved to the first error after a failed submit, input preserved after a server error, and the submit button disabled while pending | NFR-003 |
| FE-G-06 | P0 | Forms use Server Actions with useActionState and the shared Zod schemas from src/lib/contracts.ts | NFR-009 |
| FE-G-07 | P0 | A client-generated idempotency key is created once per form mount and sent with create and submit actions | NFR-009 |
| FE-G-08 | P0 | No window.alert, confirm or prompt. Confirmations use the ConfirmDialog component | PRD |
| FE-G-09 | P0 | Each route has a loading.tsx skeleton that matches the final layout to prevent layout shift | NFR-001 |
| FE-G-10 | P0 | Each route group has an error.tsx that shows a friendly message and a reference ID, with a Try again button | NFR-006 |
| FE-G-11 | P0 | Demo mode shows a banner at the top of every page, and rows with is\_sample show a SAMPLE badge | FR-052 |
| FE-G-12 | P0 | Every page sets a title in the form Page | Missing Part, noindex metadata, and the viewport with viewport-fit cover |
| FE-G-13 | P0 | Photos use a plain img element with width, height, alt text from the part description, and loading lazy. When a signed URL has expired (image error), the page refetches its view model once | SDD 5.7 |
| FE-G-14 | P0 | A skip-to-content link, a visible focus ring on every interactive element, and dialogs that trap focus and close on Escape | NFR-003 |
| FE-G-15 | P0 | A token is never rendered or logged except in the buyer's own Save this link panel and in the operator's once-only link results | SDD 9.1 |
| FE-G-16 | P0 | Interactive elements carry data-testid in kebab-case in the form page-element, for example new-submit | SDD 10 |
| FE-G-17 | P1 | After 3 failed polls the page shows a Reconnecting banner and retries with backoff of 10, 20, 40, then 60 seconds | NFR-007 |
| FE-G-18 | P1 | A state gallery route at /dev/states renders every page with fixture data, available only when NODE\_ENV is not production | Section 9 |

Target (to be measured, not a claim): under 150 KB of first-load JavaScript on /new and /s/\[token\], read from the next build output.

## 4. Design system

### 4.1 Tokens

Define these as CSS variables in the Tailwind theme (globals.css). The colours are a starting palette. Every text and background pair must meet WCAG AA (4.5 to 1 for normal text), so check them with a contrast tool before locking.

| Token | Value | Use |
| --- | --- | --- |
| --color-bg | #F8FAFC | Page background |
| --color-surface | #FFFFFF | Cards, dialogs, inputs |
| --color-text | #0F172A | Body text |
| --color-muted | #475569 | Secondary text |
| --color-border | #CBD5E1 | Borders, dividers |
| --color-primary | #1D4ED8 | Primary buttons, links |
| --color-primary-hover | #1E40AF | Hover and pressed |
| --color-success | #15803D | Fitted, confirmed |
| --color-warning | #B45309 | Needs attention |
| --color-danger | #B91C1C | Errors, destructive |
| --color-info | #0369A1 | Informational banners |

| Aspect | Rule |
| --- | --- |
| Font | System UI stack (no web font, so first paint is fast). Part numbers use the system monospace stack so 0 and O are distinguishable |
| Sizes | Body 16 px, small 14 px, h2 20 px, h1 24 px. Inputs are never below 16 px so iOS does not zoom |
| Spacing | 4 px scale: 4, 8, 12, 16, 24, 32 |
| Radius | 8 px cards and buttons, 6 px inputs, full for chips |
| Tap target | At least 44 x 44 px |
| Width | Public pages are centred with a maximum of 480 px. Operator pages use a maximum of 1280 px |
| Elevation | Borders first. One soft shadow for dialogs only |
| Icons | lucide-react, 20 px, always paired with text |
| Motion | Short fades only. Respect prefers-reduced-motion |

### 4.2 Status chips

Status is conveyed by text, an icon and a colour, never by colour alone.

| Status | Buyer label | Operator label | Colour |
| --- | --- | --- | --- |
| NEW | Request received | New | Grey |
| SOURCING | Finding your part | Sourcing | Blue |
| OFFER\_RECEIVED | Offer ready | Offer ready | Amber |
| ACCEPTED | Offer accepted | Accepted | Indigo |
| READY | On its way or ready | Ready | Teal |
| RECEIVED | Received | Received | Teal |
| CLOSED\_FITTED | Done, part fitted | Fitted | Green |
| CLOSED\_MISMATCH | Closed, part did not fit | Mismatch | Red |
| NO\_SUPPLY | No stock found | No supply | Red |
| CANCELLED | Cancelled | Cancelled | Grey |

Offer statuses (operator only): requested = Waiting, confirmed = Confirmed, declined = Declined, no\_reply = No reply, accepted = Accepted, not\_selected = Not selected, withdrawn = Withdrawn.

### 4.3 Component inventory

| Component | Purpose | Key props | Used on |
| --- | --- | --- | --- |
| PublicShell | Header, banner, 480 px column, disclaimer footer | children | /, /new, /r, /s |
| OpsShell | Top bar, live indicator, sign out | children, live | /ops pages |
| DemoBanner, SampleBadge | Demo mode and sample labelling | none | all |
| StatusChip | Status with icon and text | status, audience | /r, /ops |
| Field | Label, control, hint, error wiring | name, label, hint, error, required | all forms |
| PhotoPicker | Choose, compress, upload, preview, remove, retry | kind, token, onUploaded(path) | /new, /s, ops manual offer |
| PartNumberInput | Text input with optional suggestions | value, onSelect | /new |
| DateTimeField | datetime-local interpreted as IST, with quick presets | name, min, presets | /new, /s |
| UrgencyPicker | Radio group Now, Today, This week | name | /new |
| Timeline | Events in plain language, newest first | items | /r, /ops/\[id\] |
| OfferCard | Buyer view of one offer | offer, onAccept, canAccept | /r |
| ConfirmDialog | Accessible confirmation | title, body, confirmLabel, tone | /r, /ops |
| CopyButton, ShareButton | Clipboard and Web Share with fallback | text | /r, /ops/\[id\] |
| WhatsAppButton | Opens a wa.me link in a new tab with rel noopener | url, label | /ops/\[id\] |
| DataTable | Sortable table with row links | columns, rows | /ops, /ops/metrics |
| SupplierPicker | Checkbox list with match chips and a limit of 5 | suppliers, max, onChange | /ops/\[id\] |
| EmptyState, ErrorState, Skeleton | Standard states | message, action | all |
| MetricCard | Value with n shown | label, value, n, total | /ops/metrics |

## 5. API contract

### 5.1 Conventions

- Mutations are Server Actions. Reads for token pages happen in Server Components, and the buyer page also polls one Route Handler. Uploads use one signing Route Handler. The CSV export is a Route Handler.
- Every Server Action returns a Result and never throws to the client.
- Browser code never queries the database for buyers or suppliers. The only browser Supabase usage is the operator Realtime subscription and, if the SDK route is chosen, the signed photo upload.
- Shared types and Zod schemas live in src/lib/contracts.ts and are imported by both the UI and the server.

| Error code | Meaning | UI treatment |
| --- | --- | --- |
| validation | One or more fields invalid | Inline field errors, summary at the top, focus on the first error |
| blocked\_category | Safety-critical item | Banner explaining why and telling the person to call the operator. No request is created |
| rate\_limited | Too many requests | Banner: Too many requests from this device. Try again later or call us |
| not\_found | Unknown, revoked or malformed token | Generic page: This link is not valid |
| expired | Link past its expiry | Page: This link has expired |
| closed | Request or offer already closed | Page: This request is closed. Thank you |
| forbidden | Not an operator | Redirect to /ops/login |
| conflict | State changed while the person was looking | Toast: This just changed. Refreshing. Then refetch |
| upload\_rejected | Wrong type or too large | Inline under the photo: Use a JPEG, PNG or WebP photo up to 2 MB |
| internal | Unexpected error | Banner with a reference ID and Try again |

### 5.2 Shared types

```ts
export type RequestStatus =
  | 'NEW' | 'SOURCING' | 'OFFER_RECEIVED' | 'ACCEPTED' | 'READY' | 'RECEIVED'
  | 'CLOSED_FITTED' | 'CLOSED_MISMATCH' | 'NO_SUPPLY' | 'CANCELLED';
export type OfferStatus =
  | 'requested' | 'confirmed' | 'declined' | 'no_reply' | 'accepted' | 'not_selected' | 'withdrawn';
export type Urgency = 'now' | 'today' | 'this_week';
export type Condition = 'new_sealed' | 'new_open' | 'refurbished';
export type DeliveryMode = 'pickup' | 'delivery';
export type DistanceBucket = 'under_5km' | '5_15km' | 'over_15km' | 'unknown';
export type EventType =
  | 'REQUEST_CREATED' | 'OFFER_REQUESTED' | 'OFFER_CONFIRMED' | 'OFFER_AMENDED'
  | 'OFFER_DECLINED' | 'OFFER_ACCEPTED' | 'STATUS_CHANGED' | 'RECEIVED'
  | 'OUTCOME_FITTED' | 'OUTCOME_MISMATCH' | 'REQUEST_CANCELLED'
  | 'LINK_REISSUED' | 'LINK_REVOKED' | 'MANUAL_NOTE' | 'PHYSICAL_CHECK';
export type ErrorCode =
  | 'validation' | 'blocked_category' | 'rate_limited' | 'not_found' | 'expired'
  | 'closed' | 'forbidden' | 'conflict' | 'upload_rejected' | 'internal';

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fieldErrors?: Record<string, string>; ref?: string };
export type FormState<T = void> = Result<T> | null;   // useActionState state
```

### 5.3 Buyer contracts

**View model** returned to /r/\[token\] (server render) and to the poll endpoint:

```ts
export type BuyerRequestView = {
  ref: string;                       // short reference such as MP-4F2K, safe to show
  status: RequestStatus;
  isSample: boolean;
  part: {
    text: string; manufacturer?: string; partNumber?: string;
    quantity: number; neededBy: string; urgency: Urgency; photoUrl?: string;
  };
  offers: BuyerOffer[];              // confirmed, accepted and not_selected only
  acceptedOffer?: { offerId: string; supplierName: string; supplierArea: string };
  timeline: { type: EventType; label: string; at: string }[];  // newest first, labels from 5.10
  can: { accept: boolean; cancel: boolean; markReceived: boolean; reportOutcome: boolean };
  serverTime: string;                // for clock-skew-safe countdowns
  etag: string;
};
export type BuyerOffer = {
  id: string; status: 'confirmed' | 'accepted' | 'not_selected';
  supplierLabel: string;             // area-level before acceptance
  condition: Condition; partNumberConfirmed: string;
  quantityAvailable: number; unitPriceInr: number;
  readyBy: string; deliveryMode: DeliveryMode; distanceBucket: DistanceBucket;
  photoUrl: string;
};
```

| Contract | Signature | Behaviour |
| --- | --- | --- |
| createRequest | (prev: FormState, formData: FormData) => Promise\<FormState> | Validates (5.8), blocks categories, rate limits, creates the request. On success it redirects with replace to /r/\[token\]?new=1. It returns only failures |
| acceptOffer | (token: string, offerId: string) => Promise\<Result<{ status: 'ACCEPTED' }>> | Calls accept\_offer. Conflict if the offer is no longer confirmed |
| markOutcome | (token: string, input: { outcome: 'received' or 'fitted' or 'not\_fitted'; reason?: string }) => Promise\<Result<{ status: RequestStatus }>> | received writes RECEIVED. fitted closes. not\_fitted stores the reason and returns the request to SOURCING |
| cancelRequest | (token: string) => Promise\<Result<{ status: 'CANCELLED' }>> | Allowed before ACCEPTED |

**Poll endpoint**

| Item | Specification |
| --- | --- |
| Request | GET /api/poll/request with header x-request-token: \<token>. Optional header If-None-Match: \<etag> |
| 200 | Body is Result\<BuyerRequestView>. Headers: ETag, Cache-Control no-store |
| 304 | No body when the ETag matches |
| 404 | Result with code not\_found (unknown or revoked) |
| 429 | Result with code rate\_limited (more than 12 polls per minute per token) |
| Client | usePoll every 10 seconds, paused when the tab is hidden, stopped when status is terminal (CLOSED\_FITTED, CLOSED\_MISMATCH, NO\_SUPPLY, CANCELLED) |

### 5.4 Photo upload contract

```ts
// POST /api/uploads/sign   (JSON)
type SignRequest =
  | { kind: 'request'; idempotencyKey: string; contentType: string; size: number }
  | { kind: 'offer'; token: string; contentType: string; size: number }
  | { kind: 'ops'; offerId: string; contentType: string; size: number }; // operator session
type SignResponse = Result<{ path: string; uploadToken: string; signedUrl: string }>;
```

| Status | When |
| --- | --- |
| 200 | Signed URL issued for a server-chosen path |
| 400 | upload\_rejected: content type not JPEG, PNG or WebP, or size over 2 MB |
| 404 or 410 | not\_found, expired or closed for an offer token |
| 429 | rate\_limited |
| 403 | forbidden for kind ops without an operator session |

**Client flow:** choose file, check type and size, compress in the browser (long side at most 1600 px, quality about 0.8, retry at lower quality until under 1 MB), call sign, upload to the signed URL, keep the returned path in a hidden field named photoPath, submit the form. Upload with the supabase-js uploadToSignedUrl method or an equivalent PUT, and verify the exact call against the current supabase-js documentation when you build it. On failure show Retry and Remove photo.

### 5.5 Supplier contracts

```ts
export type SupplierOfferView = {
  ref: string;
  state: 'open' | 'submitted' | 'declined' | 'closed' | 'expired';
  part: { text: string; manufacturer?: string; partNumber?: string; quantity: number;
          neededBy: string; buyerArea: string; photoUrl?: string };
  expiresAt: string; serverTime: string;
  myResponse?: {
    status: OfferStatus; condition?: Condition; partNumberConfirmed?: string;
    quantityAvailable?: number; unitPriceInr?: number; deliveryMode?: DeliveryMode;
    readyBy?: string; photoUrl?: string; notes?: string;
  };
};   // never contains buyer name, phone, plant or any other supplier's data
```

| Contract | Signature | Behaviour |
| --- | --- | --- |
| getSupplierOfferView | (token: string) => Promise\<Result\<SupplierOfferView>> | Used by the page. not\_found, expired and closed map to the generic pages |
| submitOfferResponse | (prev: FormState, formData: FormData) => Promise\<FormState<{ state: 'submitted' or 'declined' }>> | Calls record\_offer\_response. Allowed again (amend) until the buyer accepts |

### 5.6 Operator contracts

```ts
export type OpsQueueRow = {
  id: string; ref: string; createdAt: string; neededBy: string; urgency: Urgency;
  partText: string; partNumber?: string; quantity: number; buyerArea: string;
  status: RequestStatus; offersSent: number; offersConfirmed: number; isSample: boolean;
};
export type SupplierOption = {
  id: string; name: string; type: 'dealer' | 'repair_shop' | 'factory'; area: string;
  categories: string[]; brands: string[]; avgResponseMin?: number;
  matchHint?: 'category' | 'brand' | 'both'; isSample: boolean;
};
export type OpsOfferRow = {
  id: string; supplierId: string; supplierName: string; status: OfferStatus;
  condition?: Condition; partNumberConfirmed?: string; quantityAvailable?: number;
  unitPriceInr?: number; readyBy?: string; deliveryMode?: DeliveryMode;
  distanceBucket: DistanceBucket; photoUrl?: string; notes?: string;
  requestedAt: string; respondedAt?: string; expiresAt: string;
};
export type OpsRequestDetail = {
  id: string; ref: string; status: RequestStatus; allowedNext: RequestStatus[];
  part: BuyerRequestView['part'];
  buyer: { plantName: string; contactName: string; phoneDigits: string; area: string };
  baselineMinutes?: number; mismatchCount: number; isSample: boolean;
  offers: OpsOfferRow[]; suppliers: SupplierOption[];
  timeline: { type: EventType; label: string; at: string; actor: string }[];
};
export type OfferLink = {
  offerId: string; supplierId: string; supplierName: string;
  supplierUrl: string; waUrl: string; expiresAt: string;   // shown once
};
```

| Contract | Signature | Behaviour |
| --- | --- | --- |
| getQueue | (filters) => Promise\<OpsQueueRow\[\]> | Server function behind the /ops page |
| getRequestDetail | (id: string) => Promise\<Result\<OpsRequestDetail>> | Server function behind /ops/\[id\] |
| createOffers | (input: { requestId: string; supplierIds: string\[\] }) => Promise\<Result<{ links: OfferLink\[\] }>> | 1 to 5 suppliers. Links are returned once and cannot be recovered, only reissued |
| enterManualOffer | (prev: FormState, formData: FormData) => Promise\<FormState> | Records a phone or WhatsApp confirmation with actor operator |
| logEvent | (input: { requestId: string; offerId?: string; type: 'MANUAL\_NOTE' or 'PHYSICAL\_CHECK'; payload: { text?: string; matches?: boolean } }) => Promise\<Result\<void>> | Notes and physical checks |
| setRequestStatus | (requestId: string, to: RequestStatus) => Promise\<Result<{ status: RequestStatus }>> | The UI offers only values in allowedNext |
| reissueLink | (input: { kind: 'request' or 'offer'; id: string }) => Promise\<Result<{ url: string }>> | Old link stops working immediately. The new URL is shown once |
| revokeLink | (input: { kind: 'request' or 'offer'; id: string }) => Promise\<Result\<void>> | Link stops working |
| getMetrics | (opts: { includeSample: boolean }) => Promise\<MetricsSummary> | Server function behind /ops/metrics |
| GET /ops/export | Query: type is requests or metrics, includeSample | text/csv with Content-Disposition attachment. 403 for non-operators |

### 5.7 Realtime contract (operator only)

| Item | Specification |
| --- | --- |
| Setup | Call supabase.realtime.setAuth() with the operator session, then create the channel |
| Channel | ops:queue with config private set to true |
| Event | broadcast event named change with payload { table: 'requests' or 'offers', id: string, op: string } |
| Client behaviour | Debounce 500 ms, then router.refresh(). On /ops/\[id\], refresh only when the id matches the open request or the offer belongs to it |
| Status | Connected shows Live. Closed or errored shows Disconnected and starts a 15-second refresh interval until the channel recovers |
| Cleanup | Remove the channel on unmount |

### 5.8 Validation schemas

The Zod schemas in src/lib/contracts.ts implement these rules. The UI validates on blur and on submit with the same schema, and the server is authoritative.

**Request form (/new)**

| Field | Control | Rules | Error message |
| --- | --- | --- | --- |
| idempotencyKey | Hidden | UUID, generated once per form mount | Something went wrong. Please reload and try again |
| website | Hidden honeypot | Must be empty | Treated as a generic failure |
| partNumber | Text, monospace | Optional, 1 to 60 characters from letters, digits, space, dot, slash, hyphen. Required when no photo | Enter the part number as printed, or add a photo |
| manufacturer | Text | Optional, at most 60 characters | Keep the brand name under 60 characters |
| partText | Text | Required, 3 to 300 characters | Describe the part in a few words |
| category | Select | Required: Bearings; Belts and pulleys; Pneumatic fittings and tubing; Contactors and relays; Motors and gearbox parts; Other (not safety equipment) | Choose a category |
| photoPath | Hidden | Optional, a path that starts with pending/ | The photo did not finish uploading. Try again or remove it |
| quantity | Number, numeric keyboard | Integer from 1 to 10000 | Enter a quantity of 1 or more |
| neededByLocal | datetime-local, read as IST | Required, at least 15 minutes from now and at most 30 days away | Choose a time at least 15 minutes from now |
| urgency | Radio | now, today or this\_week | Choose how urgent this is |
| baselineMinutes | Number | Optional integer from 0 to 10080 | Enter minutes, or leave this blank |
| plantName | Text | Required, 2 to 120 characters | Enter your plant or company name |
| contactName | Text | Required, 2 to 80 characters | Enter your name |
| phone | Tel, numeric keyboard | A 10-digit Indian mobile number starting 6 to 9, or 12 digits starting 91. Spaces, plus signs and hyphens are removed | Enter a 10-digit mobile number |
| area | Text | Required, 2 to 80 characters | Enter your area, for example Bhosari |
| machineRef | Text | Optional, at most 80 characters | Keep this under 80 characters |
| consent | Checkbox | Must be true | Tick to continue |

**Supplier response form (/s/\[token\])**

| Field | Control | Rules | Error message |
| --- | --- | --- | --- |
| token | Hidden | Required | This link is not valid |
| decision | Two buttons | have or decline | Choose an option |
| condition | Radio | new\_sealed or new\_open (refurbished is not offered in the demo) | Choose the condition |
| partNumberConfirmed | Text, monospace | Required with have, 1 to 60 characters | Enter the part number printed on the item |
| quantityAvailable | Number | Integer from 1 to 100000 | Enter how many you can supply |
| unitPriceInr | Number | Greater than 0, at most 10,000,000, at most 2 decimals | Enter the price per piece in rupees |
| deliveryMode | Radio | pickup or delivery | Choose pickup or delivery |
| readyByLocal | datetime-local, IST | Not in the past, at most 30 days away | Choose when it will be ready |
| photoPath | Hidden | Required with have | Add a photo of the actual item |
| notes | Textarea | Optional, at most 300 characters | Keep notes under 300 characters |

**Manual offer (operator dialog):** the same fields as the supplier form, plus supplierId (required, one of the suppliers already sent this request), source (phone, whatsapp or in\_person), and distanceBucket. The photo is uploaded with kind ops.

**Outcome form (buyer):** outcome is received, fitted or not\_fitted. reason is required for not\_fitted, 5 to 300 characters: Tell us briefly what was wrong.

### 5.9 Blocked categories

The category list excludes safety equipment. In addition, the client and the server check partText, manufacturer and machineRef (case-insensitive) for words from a blocked list. The server list is authoritative. Starting list, to be reviewed with a maintenance engineer: pressure relief, relief valve, safety valve, brake, hoist, crane, lifting, sling, interlock, light curtain, emergency stop, fire, gas detector.

When a word matches, the form shows: We cannot help with safety-critical parts in this demo. Please contact your usual supplier or call us. No request is created.

### 5.10 Timeline labels

| Event type | Buyer sees | Operator sees | Supplier sees |
| --- | --- | --- | --- |
| REQUEST\_CREATED | Request received | Request created by buyer | Nothing |
| OFFER\_REQUESTED | We contacted a nearby supplier | Sent to {supplier} | Nothing |
| OFFER\_CONFIRMED | A supplier confirmed stock | {supplier} confirmed at {price} for {qty} | Own state only |
| OFFER\_AMENDED | A supplier updated an offer | {supplier} amended the offer | Own state only |
| OFFER\_DECLINED | Hidden | {supplier} declined | Own state only |
| OFFER\_ACCEPTED | You accepted an offer | Buyer accepted {supplier} | Own state only |
| STATUS\_CHANGED | Shown only for READY (Your part is ready or on its way) and NO\_SUPPLY (We could not find stock yet). Otherwise hidden | Status set to {status} by operator | Nothing |
| RECEIVED | You marked the part as received | Buyer received the part | Nothing |
| OUTCOME\_FITTED | You confirmed the part fitted | Part fitted | Nothing |
| OUTCOME\_MISMATCH | You reported the part did not fit. We are looking again | Part did not fit: {reason} | Nothing |
| REQUEST\_CANCELLED | You cancelled the request | Buyer cancelled | The page shows the closed state |
| LINK\_REISSUED, LINK\_REVOKED | Hidden | Link reissued or revoked | Nothing |
| MANUAL\_NOTE | Hidden | Note: {text} | Nothing |
| PHYSICAL\_CHECK | Hidden | Physical check: matches or does not match | Nothing |

## 6. Page specifications

Each page lists its purpose, wireframe, requirements, states, copy and test hooks.

### 6.1 Home /

**Purpose:** explain the service in a few lines and send a buyer to the form. **Audience:** anyone with the URL. **Data:** none, fully static.

```
+--------------------------------------+
| DEMO: sample data may be shown       |
+--------------------------------------+
| Missing Spare Part                   |
|                                      |
| Need a spare part urgently?          |
| Tell us what you need. We ask nearby |
| dealers and repair shops to confirm  |
| stock, and you choose an offer.      |
|                                      |
| [ Request a part ]                   |
|                                      |
| How it works                         |
| 1  Describe the part                 |
| 2  Suppliers confirm stock and send  |
|    a photo of the actual item        |
| 3  You choose an offer and pick up   |
|                                      |
| This is a demo. We do not take       |
| payments or sell parts.              |
| Operator sign in                     |
+--------------------------------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-H-01 | P0 | One primary button, Request a part, linking to /new | FR-010 |
| FE-H-02 | P0 | A three-step How it works list as in the wireframe | PRD |
| FE-H-03 | P0 | A demo notice stating that no payments are taken and that the supplier is the seller of record | PRD 16 |
| FE-H-04 | P0 | A small text link Operator sign in to /ops/login, visually secondary | FR-002 |

The page makes no performance, savings or speed claims. **Test ids:** home-request-cta, home-operator-link.

### 6.2 Request form /new

**Purpose:** let a buyer describe an urgent part in under 90 seconds. **Audience:** a maintenance or stores person on a phone, possibly on a factory floor with a slow connection. **Data:** the catalog suggestion function (P1) and the actions in 5.3 and 5.4.

```
+--------------------------------------+
| Request an urgent part               |
|                                      |
| Part number                          |
| [ 6205-2RS                        ]  |
| Brand (optional)                     |
| [ SKF                             ]  |
| What is it? *                        |
| [ Deep groove bearing, motor side ]  |
| Category *  [ Bearings          v ]  |
|                                      |
| Photo of the part or its label       |
| [ Take or choose a photo ]           |
|                                      |
| Quantity *      Needed by *          |
| [ 2 ]           [ 14 Dec, 6:00 pm ]  |
| ( In 2 hours ) ( Today 6 pm )        |
| How urgent? *                        |
| (o) Now  ( ) Today  ( ) This week    |
| How long does it usually take you    |
| to find this part? (minutes)         |
| [ 240 ]                              |
|--------------------------------------|
| About you                            |
| Plant or company *  [            ]   |
| Your name *         [            ]   |
| Mobile *            [            ]   |
| Area *              [            ]   |
| [x] I agree to my details being      |
|     stored for this demo. Suppliers  |
|     see only the part and your area. |
|                                      |
| [ Send request ]                     |
+--------------------------------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-N-01 | P0 | Fields, order and rules exactly as in 5.8 | FR-010 |
| FE-N-02 | P0 | Validate on blur and on submit with the shared schema. Show inline errors and a summary at the top. Move focus to the first error | AC-010, NFR-003 |
| FE-N-03 | P0 | Helper text under part number: Copy it exactly as printed, including any letters after the number. Either a part number or a photo is required | AC-010 |
| FE-N-04 | P0 | As the person types, show the blocked-category warning when a blocked word appears. The server check is authoritative. Submission is blocked and no request is created | FR-011, AC-011 |
| FE-N-05 | P0 | PhotoPicker: accept JPEG, PNG and WebP up to 2 MB, open the camera on phones, compress in the browser to about 1 MB and 1600 px, show a progress bar and a thumbnail, allow Remove and Retry | FR-014, AC-014 |
| FE-N-06 | P0 | Submit is disabled while a photo is compressing or uploading and while the action is pending. Show Sending... with a spinner | NFR-009 |
| FE-N-07 | P0 | On success, redirect with replace to /r/\[token\]?new=1 | FR-015 |
| FE-N-08 | P0 | A hidden honeypot field named website: aria-hidden, tabindex -1, autocomplete off, positioned off-screen | FR-016 |
| FE-N-09 | P0 | A required consent checkbox with the exact text in the wireframe and a link to the privacy summary | NFR-005 |
| FE-N-10 | P0 | Mobile keyboards: inputMode numeric for quantity and baseline, tel with autocomplete tel-national for the phone, text with autocapitalize characters for part number | NFR-001 |
| FE-N-11 | P0 | Server errors keep all entered values. rate\_limited and blocked\_category show a banner above the button | FR-016 |
| FE-N-12 | P1 | Needed-by presets: In 2 hours, Today 6 pm, Tomorrow 10 am. They fill the field and remain editable | FR-010 |
| FE-N-13 | P1 | Part number suggestions after 250 ms of typing, as an accessible combobox (role combobox, listbox, aria-activedescendant). Selecting fills part number, brand, description and category | FR-013 |
| FE-N-14 | P2 | Save a draft in sessionStorage so a refresh does not lose input | NFR-001 |

**States**

| State | Behaviour |
| --- | --- |
| Idle | Empty form, nothing selected |
| Compressing or uploading photo | Progress bar, submit disabled |
| Upload failed | Message with Retry and Remove photo. Submit stays disabled until resolved or removed |
| Validation failed | Inline errors, focus on the first |
| Blocked category | Banner with the explanation in 5.9 |
| Rate limited | Banner from 5.1 |
| Submitting | Button shows Sending, all fields read-only |
| Server error | Banner with reference ID and Try again, input preserved |
| Success | Redirect to the tracking page |

**Test ids:** new-part-number, new-brand, new-description, new-category, new-photo-input, new-photo-remove, new-quantity, new-needed-by, new-urgency-now, new-urgency-today, new-urgency-week, new-baseline, new-plant, new-name, new-phone, new-area, new-consent, new-submit, new-error-summary.

### 6.3 Buyer tracking /r/\[token\]

**Purpose:** show what is happening, let the buyer accept an offer, and close the loop. **Audience:** the buyer who holds the link. **Data:** BuyerRequestView from the server render and the poll endpoint (5.3).

```
+--------------------------------------+
| Request MP-4F2K      [ Offer ready ] |
| 2 x SKF 6205-2RS                     |
| Needed by today, 6:00 pm             |
+--------------------------------------+
| Save this link (first visit only)    |
| It is the only way back to this page.|
| [ Copy link ]  [ Share ]             |
+--------------------------------------+
| Offers (2)                           |
| +----------------------------------+ |
| | Dealer, Bhosari                  | |
| | [photo]  New, sealed             | |
| | Rs 1,240 each  .  2 of 2 = 2,480 | |
| | Ready by 3:30 pm . Pickup . <5km | |
| | [ Accept this offer ]            | |
| +----------------------------------+ |
| | Repair shop, Chakan  (Partial)   | |
| | ...                              | |
| +----------------------------------+ |
|                                      |
| Progress                             |
| 3:05 pm  A supplier confirmed stock  |
| 2:51 pm  We contacted a supplier     |
| 2:46 pm  Request received            |
|                                      |
| Updated 3:06 pm   [ Refresh ]        |
| [ Cancel request ]                   |
+--------------------------------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-R-01 | P0 | Header with ref, StatusChip (buyer labels from 4.2), part summary and needed-by | FR-040 |
| FE-R-02 | P0 | When the URL has new=1, show the Save this link panel with Copy link and, when navigator.share exists, Share. Copy falls back to selecting the text when the clipboard API is unavailable. The panel is dismissible and the new parameter is removed from the URL after dismissal | FR-001 |
| FE-R-03 | P0 | Timeline in plain language, newest first, labels from 5.10, absolute IST time | FR-040 |
| FE-R-04 | P0 | While there are no offers, show: We are contacting nearby suppliers. This page updates by itself. Make no promise about timing | FR-040 |
| FE-R-05 | P0 | An OfferCard for each confirmed offer showing supplier label, condition, confirmed part number in monospace, unit price, quantity offered against requested with total, ready-by, delivery mode, distance bucket and a photo thumbnail. A Partial badge when quantity offered is below requested | FR-040, clarification 3 |
| FE-R-06 | P0 | Accept opens a ConfirmDialog summarising part, quantity, price and ready-by. Confirm calls acceptOffer. On success the page refreshes. On conflict it shows the conflict toast and refetches | FR-041, AC-041 |
| FE-R-07 | P0 | After acceptance, show the accepted offer prominently with the supplier name and area and the line: Our team will message you the pickup details on WhatsApp. Other offers collapse under Not selected | FR-041 |
| FE-R-08 | P0 | After acceptance a button I have received the part. Then the question Did it fit? with Yes it fitted and No it did not fit. No requires a reason | FR-042, AC-042 |
| FE-R-09 | P0 | A banner after a mismatch: We are looking for another part. Offers reappear as they arrive | FR-042 |
| FE-R-10 | P0 | Cancel request is available before acceptance and uses a ConfirmDialog | FR-043 |
| FE-R-11 | P0 | Poll every 10 seconds with ETag, pause when the tab is hidden, stop at terminal statuses, show Updated hh:mm and a manual Refresh button | FR-040, AC-040, NFR-007 |
| FE-R-12 | P0 | An offer thumbnail opens a larger image in a dialog | FR-040 |
| FE-R-13 | P1 | With 2 or more offers, show Fastest (earliest ready-by) and Lowest price badges computed on the client. No recommendation language | FR-044 |
| FE-R-14 | P0 | not\_found renders the generic invalid-link page, and a closed request shows its final state read-only | AC-030 |

**States**

| State | Behaviour |
| --- | --- |
| Loading | Skeleton matching the header, one card and the timeline |
| New request, no offers | Waiting message, timeline with one entry |
| Offers available | Cards, Accept enabled when can.accept is true |
| Accepted | Accepted card, received button, others collapsed |
| Received | Did it fit question |
| Closed fitted | Final summary: Done. The part fitted. Thank you. Read-only |
| Mismatch reopened | Banner and normal offer flow |
| No supply | We could not find stock yet. Our team will contact you |
| Cancelled | Final state read-only |
| Reconnecting | Banner after 3 failed polls (FE-G-17) |
| Invalid link | Generic page |

**Test ids:** request-status, request-save-link, request-copy-link, request-offer-card, request-accept, request-accept-confirm, request-received, request-fitted-yes, request-fitted-no, request-reason, request-cancel, request-refresh, request-timeline.

### 6.4 Supplier confirmation /s/\[token\]

**Purpose:** let a dealer or repair shop confirm stock in under a minute, on a phone, in one hand. **Audience:** a supplier who tapped a WhatsApp link. **Data:** SupplierOfferView (5.5). The page never shows buyer name, phone or plant, or any other supplier.

```
+--------------------------------------+
| Urgent part request       MP-4F2K    |
|                                      |
| SKF 6205-2RS   x 2                   |
| Deep groove bearing, motor side      |
| [ photo of the part ]                |
| Needed by 6:00 pm today . Bhosari    |
| Please reply within 1 h 42 min       |
|                                      |
| [        I have it        ]          |
| [    I do not have it     ]          |
+--------------------------------------+

(after I have it)
| Condition *                          |
| (o) New, sealed  ( ) New, opened     |
| Part number printed on the item *    |
| [ 6205-2RS                        ]  |
| How many can you supply? *  [ 2 ]    |
| Price per piece (Rs) *  [ 1240    ]  |
| Ready by *  [ 14 Dec, 3:30 pm     ]  |
| (o) I will hold it for pickup        |
| ( ) I can deliver                    |
| Photo of the actual item and label * |
| [ Take a photo ]                     |
| Notes (optional)                     |
| [                                 ]  |
| [ Send confirmation ]                |
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-S-01 | P0 | Show only part description, brand, part number, quantity, needed-by, buyer area and the part photo. Never render buyer or other supplier data | FR-030, AC-030 |
| FE-S-02 | P0 | A countdown to expiresAt computed from serverTime and the device clock offset, so a wrong phone clock does not mislead. At zero the page switches to the expired state | FR-033 |
| FE-S-03 | P0 | Two large buttons, I have it and I do not have it, each at least 56 px tall. I have it reveals the form below without leaving the page | FR-031 |
| FE-S-04 | P0 | Form fields and rules as in 5.8. The photo is required, with the hint Photograph the actual item and its label. A confirmation cannot be sent without it | FR-031, AC-031 |
| FE-S-05 | P0 | The quantity may be less than requested. When it is, show the note The buyer asked for 2. You are offering 1 | Clarification 3 |
| FE-S-06 | P0 | On send, show Thank you. We will tell you if the buyer chooses your offer, and an Edit my reply button | FR-032 |
| FE-S-07 | P0 | I do not have it records a decline and shows Thank you for letting us know, with a Change my mind link while the request is open | FR-031 |
| FE-S-08 | P0 | Edit my reply reopens the form with earlier values filled in and sends the amendment. Edits stop when the buyer accepts or the request closes | FR-032 |
| FE-S-09 | P0 | Closed and expired pages show only a short message and nothing about the request or other suppliers | FR-033 |
| FE-S-10 | P0 | Unknown or revoked tokens show the generic invalid-link page, identical to the buyer page | SDD 9.1 |
| FE-S-11 | P0 | Double taps do not duplicate a response (pending state plus idempotency key) | NFR-009 |
| FE-S-12 | P0 | The page stores nothing about the supplier in the browser | NFR-005 |

**States**

| State | Behaviour |
| --- | --- |
| open | Part card and the two buttons |
| Form open | Form shown, decision buttons collapse into a header |
| Uploading photo | Progress bar, send disabled |
| submitted | Thank-you, Edit my reply |
| declined | Thank-you, Change my mind |
| closed | The buyer has chosen or cancelled: This request is closed. Thank you |
| expired | This link has expired |
| Invalid | This link is not valid |
| Validation or server error | Inline errors or a banner with a reference ID, values preserved |

**Test ids:** supplier-part, supplier-countdown, supplier-have, supplier-decline, supplier-condition-sealed, supplier-condition-open, supplier-part-number, supplier-qty, supplier-price, supplier-ready-by, supplier-delivery-pickup, supplier-delivery-deliver, supplier-photo-input, supplier-notes, supplier-submit, supplier-edit.

### 6.5 Operator sign-in /ops/login

```
+--------------------------------------+
| Operator sign in                     |
| Email    [                        ]  |
| Password [                        ]  |
| [ Sign in ]                          |
+--------------------------------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-L-01 | P0 | Email and password form posted to a Server Action that calls Supabase signInWithPassword. A failure shows one message for every cause: Email or password is incorrect | FR-002 |
| FE-L-02 | P0 | After sign-in, redirect to the next parameter only when it begins with /ops, otherwise to /ops | FR-002 |
| FE-L-03 | P0 | No sign-up link, no password reset flow in the demo. Operators are provisioned by script | FR-002 |
| FE-L-04 | P0 | A signed-in user without the operator role sees the same sign-in page and is signed out | AC-002 |
| FE-L-05 | P1 | A TOTP code step when MFA is enabled | SDD 9.1 |

**Test ids:** login-email, login-password, login-submit, login-error.

### 6.6 Operator queue /ops

**Purpose:** show what needs attention right now. **Audience:** the operator at a desk or on a laptop beside the phone. **Data:** OpsQueueRow\[\] from the server, refreshed by Realtime (5.7).

```
+----------------------------------------------------------------------+
| Missing Part Ops    Queue  Metrics            ops@team   [Sign out]  |
+----------------------------------------------------------------------+
| (o) Live    Show: [Open v]  Urgency: [All v]   [ ] Include sample    |
+----------------------------------------------------------------------+
| Age   Urg    Part                    Area      Status       Offers   |
| 4 m   NOW    SKF 6205-2RS x 2        Bhosari   New          0 / 0    |
| 38 m  TODAY  Gates belt B52 x 3      Chakan    Sourcing     1 / 3    |
| 2 h   TODAY  Festo QS-6 x 20         Bhosari   Offer ready  2 / 3    |
+----------------------------------------------------------------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-O-01 | P0 | A DataTable with the columns in the wireframe. The part cell is a link to /ops/\[id\] | FR-020 |
| FE-O-02 | P0 | Default sort: urgency (now, today, this\_week), then needed-by ascending. Age and needed-by are sortable | FR-020 |
| FE-O-03 | P0 | Filters: status group (Open, Needs action, Closed), urgency, Include sample. Filters live in the URL search parameters so a refresh keeps them | FR-020 |
| FE-O-04 | P0 | Needs action highlighting using named constants with these defaults: a NEW request older than 5 minutes, and an OFFER\_RECEIVED request with no acceptance after 15 minutes. The age turns amber with an icon | FR-020 |
| FE-O-05 | P0 | The Live indicator reflects the Realtime state. Disconnected shows a warning and the 15-second refresh starts | FR-020 |
| FE-O-06 | P0 | A new row highlights for 5 seconds after it arrives, and a polite live region announces New request: part | FR-020, AC-015 |
| FE-O-07 | P0 | Offers shows confirmed over sent for the request | FR-020 |
| FE-O-08 | P0 | The empty state says No open requests and offers a link to open the buyer form in a new tab for testing | FR-020 |
| FE-O-09 | P1 | Summary counts above the table: Open, Waiting for suppliers, Offers ready | FR-020 |

**States:** loading skeleton rows, empty, live, disconnected, filtered to nothing (Clear filters).

**Test ids:** ops-live, ops-filter-status, ops-filter-urgency, ops-include-sample, ops-row, ops-row-link, ops-empty.

### 6.7 Request workspace /ops/\[id\]

**Purpose:** run the concierge for one request from first contact to closing the loop. **Audience:** the operator. **Data:** OpsRequestDetail (5.6) refreshed by Realtime for this request.

```
+----------------------------------------------------------------------+
| < Queue   MP-4F2K  [Offer ready]  SAMPLE          Updated 3:06 pm    |
+----------------------+------------------------------+----------------+
| REQUEST              | SOURCING                     | TIMELINE       |
| 2 x SKF 6205-2RS     | Suppliers (pick up to 5)     | 3:05 confirmed |
| Deep groove bearing  | [Search suppliers        ]   | 2:51 sent x3   |
| Needed 6:00 pm today | [x] Dealer A  Bhosari  both  | 2:46 created   |
| [ photo ]            | [x] Shop B    Chakan   cat   | [ Add note ]   |
| Buyer: Acme, Ravi    | [ ] Dealer C  Bhosari        |                |
| [ Message buyer ]    | [ Create links (2) ]         | STATUS         |
| Usual time: 240 min  |                              | Set status [v] |
|                      | Links (shown once)           | [ Cancel ]     |
|                      |  Dealer A [Open WhatsApp]    |                |
|                      |                              | AFTER PICKUP   |
|                      | Offers                       | [ Item matches ]|
|                      |  Supplier Status Price Qty   | [ Does not ]   |
+----------------------+------------------------------+----------------+
```

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-D-01 | P0 | Three columns at 1024 px and above (request, sourcing, timeline and actions). Below that, stacked sections with a tab bar | NFR-001 |
| FE-D-02 | P0 | The request panel shows part details, photo, buyer plant, name and area, the buyer's usual time to source, a mismatch count badge, and a Message buyer button that opens wa.me | FR-021 |
| FE-D-03 | P0 | SupplierPicker lists suppliers with name, type, area, and category and brand match chips. It has a search box, enforces a maximum of 5 with the message You can send to 5 suppliers at a time, and disables suppliers that already have an offer | FR-021 |
| FE-D-04 | P1 | The ranking suggestion pre-ticks up to 5 suppliers using matchHint and avgResponseMin and labels them Suggested. Nothing is sent automatically | FR-021 |
| FE-D-05 | P0 | Create links calls createOffers and shows one LinkCard per supplier with Open WhatsApp (target blank, rel noopener), Copy link, and a local Mark sent tick. A warning states: These links are shown once. If you close this page, reissue them from the offers table | FR-022, AC-022 |
| FE-D-06 | P1 | The WhatsApp message text can be edited before opening. The client rebuilds the wa.me URL from supplierUrl and the template in 6.7.1 | FR-022 |
| FE-D-07 | P0 | The offers table shows supplier, status, condition, price, quantity, ready-by, a photo thumbnail, distance bucket (editable by the operator), time since sent, and row actions: Enter manual offer, Reissue link, Revoke link, Mark no reply (P1), Withdraw (P1) | FR-023, FR-025 |
| FE-D-08 | P0 | The manual offer dialog uses the fields in 5.8 plus source and distance bucket. The photo uploads with kind ops. Submit calls enterManualOffer | FR-023 |
| FE-D-09 | P0 | The timeline shows operator labels from 5.10 with the actor. A filter switches between All and Notes | FR-026 |
| FE-D-10 | P1 | Add note posts a MANUAL\_NOTE | FR-026 |
| FE-D-11 | P0 | The status control lists only allowedNext. CANCELLED and NO\_SUPPLY use a ConfirmDialog. READY appears only when an offer is accepted | FR-024 |
| FE-D-12 | P0 | Physical check: when the status is READY or RECEIVED the accepted offer shows Item matches and Item does not match, which log PHYSICAL\_CHECK | PRD 15 |
| FE-D-13 | P0 | Reissue or revoke the buyer link from a Links panel with a ConfirmDialog that says the old link stops working. A reissued URL is shown once with Copy link | FR-025 |
| FE-D-14 | P0 | A Messages panel with the templates in 6.7.1. Each opens wa.me with the text filled in | FR-022 |
| FE-D-15 | P0 | A closed request is read-only except notes. A banner says so | FR-024 |
| FE-D-16 | P0 | On a Realtime event for this request or one of its offers, refresh the data, show a toast (Offer arrived from Dealer A) and highlight the changed row for 5 seconds | FR-020 |

#### 6.7.1 Message templates

Templates are plain text in strings.ts. Values in braces are filled by the client.

| Template | Recipient | Text |
| --- | --- | --- |
| Supplier request | Supplier | Urgent part needed near {buyerArea}: {manufacturer} {partNumber}, quantity {quantity}, needed by {neededBy}. Please reply on this link with stock, price and a photo of the item: {supplierUrl} |
| Offer ready | Buyer | We have a confirmed offer for {part}: Rs {price} each, ready by {readyBy}. Open your request page to review and accept. |
| Offer ready with link | Buyer | The same text followed by the buyer link. Available only after the operator reissues the buyer link, because links cannot be recovered |
| Pickup details | Buyer | Your part from {supplierName}, {supplierArea} is ready by {readyBy}. {operatorText} |
| Request closed | Other suppliers | The request for {part} is now closed. Thank you for responding. |

**States**

| State | Behaviour |
| --- | --- |
| Loading | Skeleton of three columns |
| New request | Supplier picker prominent, offers table empty |
| Links created | LinkCards with the once-only warning |
| Waiting for replies | Offers table rows with Waiting and time since sent |
| Offer arrived | Toast, row highlight, Message buyer enabled |
| Accepted | Accepted row marked, physical check and pickup message actions appear |
| Closed | Read-only banner |
| Not found or forbidden | Redirect to /ops or sign-in |

**Test ids:** detail-status, detail-supplier-search, detail-supplier-option, detail-create-links, detail-link-card, detail-open-whatsapp, detail-copy-link, detail-offer-row, detail-manual-offer, detail-distance, detail-status-select, detail-check-match, detail-check-nomatch, detail-reissue-buyer, detail-message-buyer, detail-timeline.

### 6.8 Metrics /ops/metrics

**Purpose:** show the evidence the demo and the slides rely on, honestly. **Audience:** the team. **Data:** MetricsSummary.

```ts
export type MetricsSummary = {
  includeSample: boolean;
  counts: { requests: number; withConfirmedOffer: number; accepted: number; received: number; fitted: number };
  ttfcMin: { median?: number; n: number };
  timeToAcceptMin: { median?: number; n: number };
  timeToReceiptMin: { median?: number; n: number };
  fulfilment: { onTime: number; total: number };
  confirmationAccuracy: { matched: number; checked: number };
  technicalAcceptance: { fitted: number; received: number };
  rows: { ref: string; createdAt: string; status: RequestStatus; ttfcMin?: number;
          baselineMin?: number; onTime?: boolean; isSample: boolean }[];
  suppliers: { supplierId: string; name: string; sent: number; confirmed: number;
               avgResponseMin?: number }[];
};
```

```
+----------------------------------------------------------------------+
| Metrics   [ ] Include sample data                  [ Export CSV ]    |
+----------------------------------------------------------------------+
| Requests 6 | First confirmed offer: median 38 min (n 5) | On time 4 of 6 |
| Accuracy 4 of 5 checked | Fitted 3 of 4 received                      |
+----------------------------------------------------------------------+
| Request   Created      Status    First offer   Usual time   On time   |
| MP-4F2K   14 Dec 2:46  Fitted    19 min        240 min      yes       |
+----------------------------------------------------------------------+
| Suppliers   Sent  Confirmed  Avg response                             |
+----------------------------------------------------------------------+
| Definitions: ...                                                      |
+----------------------------------------------------------------------+
```

The numbers in the wireframe are placeholders for layout only.

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| FE-M-01 | P0 | Metric cards for the definitions in PRD section 15. Every card shows its n, for example 4 of 6 | FR-050 |
| FE-M-02 | P0 | When n is below 10, show counts only and hide percentages and medians' trend wording, with the note Too few requests for a percentage. This keeps slides honest | PRD 15 |
| FE-M-03 | P0 | Include sample data is off by default. When on, rows and cards show a SAMPLE tag and a banner states that sample data is included | FR-052 |
| FE-M-04 | P0 | A per-request table with first-offer time beside the buyer's usual time to source | FR-050 |
| FE-M-05 | P0 | A supplier table with offers sent, confirmed and average response time | FR-050 |
| FE-M-06 | P0 | A definitions block that repeats the metric definitions and states which rows are simulated | PRD 15 |
| FE-M-07 | P1 | Export CSV downloads requests or metrics through GET /ops/export | FR-051 |

**States:** no data (No requests yet), sample-only data (banner), mixed data, small-n (counts only).

**Test ids:** metrics-card, metrics-sample-toggle, metrics-row, metrics-supplier-row, metrics-export.

## 7. Error pages, copy and global states

### 7.1 Generic pages

| Page | Trigger | Heading | Body | Actions |
| --- | --- | --- | --- | --- |
| Invalid link | Unknown, revoked or malformed token | This link is not valid | Check that you copied the whole link. If our team sent it to you, ask them for a new one | None |
| Expired | Offer link past expiry | This link has expired | If you still need this part, ask our team for a new link | None |
| Closed | Request or offer closed | This request is closed | Thank you for your time | None |
| Not found | Unknown route | Page not found | The page you wanted does not exist | Go to home |
| Error | Uncaught error in a route group | Something went wrong | Reference: {ref}. Please try again | Try again |
| Offline (P1) | navigator.onLine is false | You are offline | What you typed is kept. We will retry when you are back online | None |

The invalid-link page is identical for buyers and suppliers and gives no hint about whether a token ever existed.

### 7.2 Copy rules

- Plain English, short sentences, buttons start with a verb, no exclamation marks.
- Say part number, not MPN or SKU. Say supplier, not vendor.
- Never promise timing and never use the words guaranteed, instant or best price.
- Use the Indian number format (1,24,000) and the Rs prefix for money on screen.
- Error messages say what to do next, not what went wrong in technical terms.

### 7.3 Dictionary excerpt (src/lib/strings.ts)

| Key | Text |
| --- | --- |
| common.demoBanner | Demo: sample data may be shown. No payments are taken |
| common.sample | SAMPLE |
| common.tryAgain | Try again |
| common.refresh | Refresh |
| common.copyLink | Copy link |
| common.copied | Link copied |
| home.title | Need a spare part urgently? |
| home.cta | Request a part |
| new.title | Request an urgent part |
| new.photo.hint | A clear photo of the part or its label helps suppliers confirm the exact match |
| new.partNumber.hint | Copy it exactly as printed, including any letters after the number |
| new.consent | I agree to my details being stored for this demo. Suppliers see only the part and your area |
| new.submit | Send request |
| new.blocked | We cannot help with safety-critical parts in this demo. Please contact your usual supplier or call us |
| request.saveLink.title | Save this link |
| request.saveLink.body | It is the only way back to this page |
| request.waiting | We are contacting nearby suppliers. This page updates by itself |
| request.accept.title | Accept this offer? |
| request.accept.body | Our team will message you the pickup details on WhatsApp |
| request.received | I have received the part |
| request.fit.question | Did it fit? |
| request.fit.done | Done. The part fitted. Thank you |
| supplier.have | I have it |
| supplier.decline | I do not have it |
| supplier.photo.hint | Photograph the actual item and its label |
| supplier.thanks | Thank you. We will tell you if the buyer chooses your offer |
| ops.empty | No open requests |
| ops.links.once | These links are shown once. If you close this page, reissue them from the offers table |
| metrics.smallN | Too few requests for a percentage |

## 8. Accessibility and QA

### 8.1 Accessibility checks by page

| Page | Specific checks |
| --- | --- |
| / | One h1, the call to action is a link styled as a button, skip link works |
| /new | Every field labelled, errors announced and linked, radio groups use fieldset and legend, the combobox follows the ARIA pattern, the photo button is a real button with a text label |
| /r/\[token\] | Status chip has text and icon, dialogs trap focus, the timeline is a list, polling updates are announced politely and not repeatedly, images have alt text |
| /s/\[token\] | Large touch targets, the countdown is not announced every second (announce at 10, 5 and 1 minute), form errors linked |
| /ops/login | Labelled inputs, the error is announced |
| /ops | Table has captions and sortable headers with aria-sort, the live region announces new requests, row highlight is not the only cue |
| /ops/\[id\] | Landmarks for the three columns, dialogs trap focus, the toast region is polite, every action is keyboard reachable |
| /ops/metrics | Cards have text labels, tables have headers, small-n notes are text |

Run axe in Playwright on all eight pages and fix every serious or critical finding (NFR-003).

### 8.2 Device and browser matrix

| Target | Why |
| --- | --- |
| Mid-range Android phone, Chrome, throttled to a slow 4G profile | The expected buyer and supplier device |
| iPhone, Safari | Photo capture and viewport behaviour differ |
| Desktop Chrome and Edge | Operator workflow |
| Firefox desktop | Quick pass |
| Viewport widths 360, 390, 768, 1024 and 1440 px | Layout breakpoints |

### 8.3 Test conventions

- Prefer role and label selectors in Playwright. Use data-testid where roles are ambiguous, with the ids listed under each page.
- Public-page tests run in a mobile viewport. Operator tests run at 1280 px.
- Every state in the page state tables has a fixture and at least one visual or DOM assertion.

### 8.4 Requirement to proof

| Frontend requirement | Backend FR or AC | Proof |
| --- | --- | --- |
| FE-N-02, FE-N-03 | AC-010 | E2E: submit with no part number and no photo |
| FE-N-04 | AC-011 | E2E: blocked word, no request created |
| FE-N-05 | AC-014 | E2E: 5 MB file and SVG rejected |
| FE-N-07 | AC-015 | E2E: tracking page appears and the queue row arrives within 5 seconds |
| FE-S-01 | AC-030 | Unit on the view model and E2E checking the HTML has no buyer data |
| FE-S-04 | AC-031 | E2E: no photo, offer stays requested |
| FE-R-11 | AC-040 | E2E: offer appears within 15 seconds |
| FE-R-06 | AC-041 | E2E: two offers, accept one |
| FE-R-08 | AC-042 | E2E: Not fitted returns to sourcing |
| FE-L-04 | AC-002 | E2E: non-operator redirected |
| FE-O-06 | AC-015 | E2E: row appears and is announced |
| FE-D-05 | AC-022 | Integration: three links and three wa.me URLs |
| FE-M-01 | AC-050 | pgTAP plus a UI check that the card equals the SQL result |
| FE-G-05, FE-G-14 | NFR-003 | axe on eight pages |
| FE-G-01, FE-G-09 | NFR-001 | Device matrix and Lighthouse |

## 9. Build approach

### 9.1 Contracts first, so UI and backend work in parallel

1. Write src/lib/contracts.ts with every type and Zod schema in section 5. Both sides import it.
2. Write src/mocks/fixtures.ts with one fixture per state in the page state tables.
3. Put every server read and action behind one interface in src/server/data. Provide a mock implementation and the Supabase implementation, selected by the environment variable DATA\_SOURCE (mock or supabase).
4. The build fails if DATA\_SOURCE is mock when NODE\_ENV is production. Mock mode must never reach the demo.
5. The builder of the UI can then finish and test every screen before the database exists, and the backend builder swaps the implementation without touching components.

If you are one builder, you can skip the mock layer and build each page against the real backend as the migrations land.

### 9.2 State gallery (P1)

A route at /dev/states lists each page with a switch for every state and renders it with the fixtures. It returns 404 in production. It speeds up design review, supports the demo fallback screenshots, and gives Playwright stable targets.

### 9.3 Frontend folder layout

```
src/
  app/
    page.tsx  new/  r/[token]/  s/[token]/
    ops/login/  ops/  ops/[id]/  ops/metrics/  ops/export/route.ts
    dev/states/      # non-production only
  components/
    ui/              # Field, StatusChip, ConfirmDialog, DataTable, Skeleton
    shells/          # PublicShell, OpsShell, DemoBanner
    request/         # OfferCard, Timeline, SaveLinkPanel
    supplier/        # ResponseForm
    ops/             # QueueTable, SupplierPicker, LinkCard, OffersTable, ManualOfferDialog
    photo/           # PhotoPicker, compress.ts
  lib/  contracts.ts  strings.ts  format.ts  whatsapp.ts
  mocks/  fixtures.ts
```

### 9.4 Build order

| Order | Work | SDD tasks | Reason |
| --- | --- | --- | --- |
| 1 | contracts.ts, strings.ts, format helpers, design tokens, shells, Field, StatusChip, ConfirmDialog, Skeleton | T-006, start of T-010 | Everything depends on them |
| 2 | /new and PhotoPicker | T-010, T-011 | Creates the data every other page needs |
| 3 | /s/\[token\] | T-030, T-031 | The supplier confirmation is the core of the demo |
| 4 | /r/\[token\] | T-040, T-041, T-042, T-043 | Closes the loop |
| 5 | /ops/login and OpsShell | T-007 | Gate for the operator pages |
| 6 | /ops queue | T-020 | Needed to find requests |
| 7 | /ops/\[id\] | T-021, T-022, T-023 | The concierge workspace |
| 8 | /ops/metrics | T-050, T-051 | Evidence for the slides |
| 9 | Home, error pages, demo banner, state gallery | T-063 | Polish |

### 9.5 Definition of done for a page

- Every P0 requirement for the page is implemented, and each state in its state table is reachable and checked in the gallery or a test.
- All text comes from the dictionary and all dates and money use the shared formatters.
- Test ids from the page section are present.
- It works at 360 px and passes axe with no serious or critical findings.
- No token or personal data is logged. Metadata sets noindex.
- Lighthouse was run once on a throttled mobile profile and any regression against the performance target was noted.

## 10. Backend additions requested and open questions

### 10.1 Additions to the SDD spec

The frontend needs these from the backend. Apply them to the SDD spec at the next converge.

| # | Need | Used by | Suggested contract | Pri |
| --- | --- | --- | --- | --- |
| 1 | Operator can set the distance bucket on any offer | FE-D-07 | updateOfferMeta(offerId, { distanceBucket }) | P0 |
| 2 | Operator photo upload for manual offers | FE-D-08 | POST /api/uploads/sign with kind ops and an operator session | P0 |
| 3 | Supplier phone number in the operator offer rows, for closing notices | FE-D-14 | OpsOfferRow.supplierPhoneDigits, operator-only | P0 |
| 4 | logEvent accepts only MANUAL\_NOTE and PHYSICAL\_CHECK, with payload text or matches | FE-D-10, FE-D-12 | As typed in 5.6 | P0 |
| 5 | Buyer view returns supplier name and area only after acceptance | FE-R-07 | BuyerRequestView.acceptedOffer | P0 |
| 6 | Metrics medians and n computed on the server, with an includeSample option | FE-M-01 | getMetrics(opts) | P0 |
| 7 | Mark an offer no\_reply or withdrawn | FE-D-07 | setOfferStatus(offerId, status) | P1 |
| 8 | Default offer expiry of 24 hours | FE-S-02 | expires\_at set in create\_offers | P0 |

### 10.2 Open questions

1. Does the demo need a product name or logo? The pages currently use the working title Missing Spare Part.
2. Do you want the supplier name shown to the buyer before acceptance? This spec shows an area-level label only. Confirm or change.
3. Who writes the consent and privacy text linked from /new, and is a one-screen summary enough?
4. Do judges need to see the buyer pages on a desktop screen? If so, add a desktop layout for /r/\[token\] beyond the 480 px column.
5. Should buyers receive any notification outside the page (email or SMS)? The demo has none, and the operator uses WhatsApp.
6. Is Hindi or Marathi needed for the supplier page? If yes it is the first language to add, because suppliers are the least likely to read English comfortably.
7. Is one operator enough on demo day, or should two operators be able to work the same queue?
