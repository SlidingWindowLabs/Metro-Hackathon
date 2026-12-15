# Phase 2 (Day 2) Implementation Plan: Backend Full Loop (UI Deferred)

*Scope: `BT-03`, `BT-07` (offer/ops), `BT-08`, `BT-09`, `BT-10`, `BT-13` (backend, API routes, read models, services, actions, security/contract tests). UI deferred.*

## Task 1: Operator & Metrics SQL (`supabase/migrations/0006_operator_functions.sql`)
- Add `set_request_status`, `set_offer_status`, `update_offer_meta`, `log_event`, `set_request_sample`, `search_parts`, and `metrics_summary`.
- Revoke execute from `public, anon, authenticated`, grant all to `service_role`, grant `is_operator()` and `metrics_summary(boolean)` to `authenticated`.
- Push migration to hosted Supabase `pwioemyszwggouulaedc` and regenerate `lib/database.types.ts`.

## Task 2: Phase 2 Contracts, Labels & State Table
- Extend `lib/contracts.ts` with `OfferResponseSchema`, `ManualOfferSchema`, `AcceptOfferSchema`, `MarkOutcomeSchema`, `CreateOffersSchema`, `SetRequestStatusSchema`, `SetOfferStatusSchema`, `UpdateOfferMetaSchema`, `LogEventSchema`, `SignUploadSchema` (`request` | `offer` | `ops`), `BuyerRequestView`, `SupplierOfferView`, `OpsRequestDetail`, `OpsSupplierRow`, `CatalogPartHit`.
- Create `lib/labels.ts` (buyer & operator timeline labels per `FRD.md` 5.10).
- Create `lib/states.ts` (canonical transition list matching `0008_seed_transitions.sql`).

## Task 3: Upload Signing (`offer` & `ops`)
- Extend `server/uploads.ts` and `app/api/uploads/sign/route.ts` for `kind: 'offer'` (offer token auth, open/not expired, 20/hr per tokenHash) and `kind: 'ops'` (`operatorOrForbidden()`, offer exists).

## Task 4: Read Models & Polling Endpoint
- Expand `server/views/buyer.ts` (`getBuyerRequestView(token)`) with supplier redaction before acceptance, batch signed URLs, `can` flags, and deterministic ETag.
- Create `server/views/supplier.ts` (`getSupplierOfferView(token)`) with zero buyer PII (`AC-030`) and `closed`/`expired` gating.
- Expand `server/views/ops.ts` (`getOpsRequestDetail(id)`, `searchParts(q)`).
- Create `app/api/poll/request/route.ts` (`GET /api/poll/request`, ETag + 304 + 12/min rate limit).

## Task 5: Full Loop Services & Server Actions
- `server/services/offers.ts`: `createOffers`, `submitOfferResponse`, `enterManualOffer`, `setOfferStatus`, `updateOfferMeta`.
- `server/services/requests.ts`: `acceptOffer`, `markOutcome`, `cancelRequest`, `setRequestStatus`, `logEvent`, `setRequestSample`, `reissueLink`, `revokeLink`.
- `server/actions/supplier.ts`: `submitOfferResponseAction`.
- `server/actions/requests.ts`: `acceptOfferAction`, `markOutcomeAction`, `cancelRequestAction`.
- `server/actions/operator.ts`: `createOffersAction`, `enterManualOfferAction`, `setRequestStatusAction`, `setOfferStatusAction`, `updateOfferMetaAction`, `logEventAction`, `setRequestSampleAction`, `reissueLinkAction`, `revokeLinkAction` (all guarded by `operatorOrForbidden()`).

## Task 6: Unit, Contract & Security Tests + Build Verification
- `AC-030` supplier PII redaction test, `BuyerRequestView` redaction & ETag test, `operatorOrForbidden()` export-enumeration test, schema & poll route tests.
- Run `npx tsc --noEmit`, `npm test`, `npx eslint`, and `npm run build` + bundle scan.
