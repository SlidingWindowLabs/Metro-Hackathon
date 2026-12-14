# The Missing Spare Part: PRD and Technical Plan (4-Day Demo)

*Version 0.1 · December 2026 · Scope: a demo that can be built in 4 days, with a foundation for a pilot. Items marked Assumption need your confirmation.*

## 1. Summary

The Missing Spare Part is a managed urgent-sourcing service for small and mid-size manufacturers. When a machine stops and the spare is not in the store, a maintenance or stores person sends one request. The team, manually at first, sends it to a short list of nearby dealers and repair shops, collects stock-confirmed offers with photos, and helps the buyer accept one. Every step is timestamped so the team can measure time to a confirmed offer and compare it with the plant's usual route.

The 4-day demo is a concierge-backed prototype: a real front end and real data capture, with a human doing the matching and WhatsApp messaging behind the scenes. It is built to show a working workflow and honest evidence, not an automated marketplace.

## 2. Context and evidence

What the research supports:

- Unplanned outages are common in Indian industry. An ABB survey found 88% of Indian industrial businesses have one at least monthly, at a high hourly cost. Caveat: the sample is large process industries and self-reported, so it is not an SME number.
- Generic MRO marketplaces have thin economics. Moglix reported a loss of about ₹160 crore in FY26 on roughly ₹6,129 crore of revenue, and trade press says small ticket sizes make scaling hard.
- Spare-parts sharing is proven mainly inside one enterprise (Verusen, SPARETECH, BEUMER's Sparrow Networks). Sharing between competing companies is unproven.
- Density matters. Pimpri-Chinchwad and Chakan are dense industrial clusters. Butibori (Nagpur) has about 100 operating units over about 1,500 hectares, which is too sparse for a tight local network.
- Existing players include SparePartners, Ekam Invento and SpareVillage (which claims ₹1 crore GMV in six months, self-reported).

What nobody has shown: how much downtime in Indian SMEs comes from waiting for a part. The interviews in this plan produce the first local number. Until then, no claim about savings should be made.

## 3. Problem statement and users

**Problem.** When an urgent spare is not in stock, the maintenance team phones around, identifies the exact part, and chases dealers one by one. The delay is in finding and confirming a usable part, not in listing parts.

**Users.**

| User | Who | Goal | Pain today |
| --- | --- | --- | --- |
| Buyer | Maintenance head, stores or procurement at a plant with roughly 50–500 employees | Get the exact part, confirmed, fast | Unknown who has stock; unreliable replies; part identification errors |
| Supplier | Dealer or repair-shop owner or counter staff | Get qualified, ready-to-buy demand | Time wasted on vague enquiries |
| Operator | Our team member running the desk | Source quickly and log everything | Manual work, easy to lose timestamps |
| Runner (P2) | Person doing pickup or delivery | Clear pickup details | Unclear addresses and timing |

## 4. Goals, non-goals and success criteria

**Demo goals**

1. Show the full loop on the deployed app: request, supplier confirmation, buyer acceptance, receipt feedback.
2. Show real evidence: interviews, logged incidents, and timed live requests.
3. Show that the team knows what is manual, what is seeded, and what is unproven.

**Non-goals for the demo**

- Payments, escrow, stock reservation, factory-to-factory surplus sharing, ERP integration, AI or photo-based part recognition, a native mobile app, WhatsApp Business API automation.

**Success criteria (targets to measure, not claims)**

| Criterion | Target for demo day |
| --- | --- |
| Interviews and calls completed | At least 8, with incidents logged |
| Dealers or repair shops willing to confirm stock during the demo | At least 3 |
| Real or realistic timed requests run through the flow | At least 3 |
| P0 features working end to end on the deployed URL | All |
| Clean rehearsal runs by someone other than the builder | At least 2 |

## 5. Scope and priorities

| Priority | Feature | Notes |
| --- | --- | --- |
| P0 | Buyer request form | Part text, brand, part number, quantity, needed-by, photo, plant contact. Mobile-first, about 60 seconds to fill |
| P0 | Operator console | Request queue, supplier shortlist, one-tap WhatsApp message links, offer entry. This is the concierge engine |
| P0 | Supplier confirm page via private link | Have or Don't have, condition, quantity, price, ready-by, photo of the actual item. No login |
| P0 | Buyer tracking page | Status timeline, offers as they arrive, Accept button, Received and Fitted feedback |
| P0 | Event log and metrics view | Every state change timestamped |
| P0 | Seed data | 30–50 sample parts and 10–15 supplier records, with invented items labelled SAMPLE |
| P1 | Fuzzy part-number search | Postgres trigram search |
| P1 | Supplier ranking suggestion | Simple scoring, see section 12 |
| P1 | Offer comparison view | Price, ready-by, distance bucket |
| P1 | CSV export | For the evidence slide |
| P2 | Later | Hindi or Marathi labels, runner assignment, supplier response leaderboard, photo-based part ID, WhatsApp Business API, payments, stock reservation, surplus listing |

## 6. User stories and acceptance criteria

**US1. Buyer raises a request.** As a buyer, I can describe the part I need in under 90 seconds.

- A part number or a photo is required. Quantity is at least 1. Needed-by is required.
- On submit, the buyer receives a private tracking link, and the request appears in the operator queue within 5 seconds.
- Requests in excluded safety categories are blocked with a clear message (see section 16).

**US2. Operator sources the request.** As an operator, I see the queue sorted by needed-by time, and can send the request to up to 5 suppliers.

- Each send creates an offer row in state requested, with a timestamp.
- The console generates a WhatsApp link with the prefilled message and the supplier's private link. The operator taps to send.

**US3. Supplier confirms stock.** As a supplier, I open a link on my phone and answer in under a minute.

- I see the part, quantity and needed-by time. I do not see the buyer's identity beyond the area.
- If I have it, I must give condition, quantity, price, ready-by time, and a photo of the actual item. Without a photo the offer cannot become confirmed.
- My response is timestamped.

**US4. Buyer compares and accepts.** As a buyer, I see offers as they arrive and can accept one.

- Accepting records the time, and the operator can notify the other suppliers that the request is closed.

**US5. Buyer closes the loop.** As a buyer, I mark the part Received and Fitted or Not fitted with a reason.

- Not fitted reopens the request and records a mismatch reason.

**US6. Operator logs manual steps.** Phone confirmations and in-person checks can be entered as offers or events so the log stays complete.

**US7. Team exports evidence.** The team can export per-request timelines and a summary of the metrics in section 15.

## 7. Flow and state machine

**Request states**

| State | Meaning | Moves to |
| --- | --- | --- |
| NEW | Submitted by buyer | SOURCING |
| SOURCING | Operator has contacted suppliers | OFFER\_RECEIVED, NO\_SUPPLY |
| OFFER\_RECEIVED | At least one confirmed offer | ACCEPTED, SOURCING (more asked) |
| ACCEPTED | Buyer chose an offer | READY (pickup or delivery arranged) |
| READY | Part is ready or in transit | RECEIVED |
| RECEIVED | Buyer has the part | CLOSED\_FITTED, CLOSED\_MISMATCH |
| CLOSED\_FITTED | Part fitted | End |
| CLOSED\_MISMATCH | Part did not fit | SOURCING (reopened) |
| NO\_SUPPLY | No confirmed offer by deadline | SOURCING or CANCELLED |
| CANCELLED | Buyer withdrew | End |

**Offer states:** requested, confirmed, declined, no\_reply, withdrawn.

**Happy path.** Buyer submits, operator shortlists and sends, a supplier confirms with a photo, the buyer accepts, the part is picked up or delivered, the buyer marks it fitted.

**Edge cases to handle:** supplier replies after another offer is accepted (mark withdrawn); two suppliers confirm (show both); price changes after confirmation (new offer version, not an edit); buyer cancels; nobody replies by the deadline (NO\_SUPPLY).

## 8. Functional requirements

**Request form fields:** plant name, contact name, phone, area, part description, manufacturer, part number, quantity, needed-by, machine or line reference (optional), photo (optional if part number given), urgency (now, today, this week).

**Part-number handling.** Store the original text and a normalized version. Normalization only fixes formatting (see Appendix B). Suffixes and prefixes are never dropped, because for items such as bearings, a different suffix is a different part. Near matches are labelled similar and need buyer approval.

**Supplier fan-out.** The operator picks up to 5 suppliers. The ranking suggestion helps but never sends anything automatically.

**Confirmation rule.** A listing or catalogue match is never a confirmation. Only a supplier response with a fresh photo and quantity is confirmed.

**Buyer view.** A timeline of events, a card per confirmed offer (price, condition, ready-by, photo, distance bucket), and one Accept button per offer.

**Operator console.** Queue; request detail with part info, shortlist and send links; offer table with manual entry; event timeline; notes; one-click outcome logging; metrics view.

**Notifications.** For the demo, the operator sends WhatsApp messages from prefilled links. Email is optional. See Appendix A for templates.

## 9. Non-functional requirements

- Mobile-first pages that work on slow connections. Photos are compressed in the browser to about 1 MB before upload.
- Supplier page loads without login from a private link and works in a phone browser.
- Page response feels immediate for forms. Status updates appear within about 10 seconds (realtime or polling).
- No payment data. Phone numbers and plant names are personal and business data: collect with consent and delete after the demo period.
- A demo mode with clearly labelled sample data so it can run without real parties.

## 10. Technical architecture

**Recommended: Option A (a few hours of setup, then fast iteration)**

| Layer | Choice | Why |
| --- | --- | --- |
| Front end | React with Vite, one single-page app with routes /new, /r/:token (buyer), /s/:token (supplier), /ops (operator) | Fastest to ship, one codebase |
| Backend | Supabase: Postgres, Storage for photos, Auth for the operator only, optional Edge Functions | No server to run, free tier is enough for a demo |
| Hosting | Vercel or Netlify | Deploy on every push |
| Search | Postgres trigram extension (pg\_trgm) on normalized part numbers and descriptions | Fuzzy matching without a search service |
| Realtime | Supabase realtime on offers and requests, with 10-second polling as fallback | Live updates in the demo |
| Messaging | WhatsApp click-to-chat links (wa.me) with prefilled text, sent by a human | The WhatsApp Business API usually needs business verification and template approval, which is unlikely to finish in 4 days and is not needed to prove the workflow |

**Fallback: Option B (no-code, if nobody on the team can build full-stack).** Google Form for requests, a Google Sheet as the log, and a no-code app builder such as AppSheet or Glide for the supplier and buyer pages. It can ship in about a day but has weaker status tracking and a less polished demo.

**Access model.** Buyers and suppliers get unguessable random tokens (128-bit) in their links. Public clients can create requests. Reads and updates by token go through database functions, not direct table access. The operator console is behind a login. Do not use sequential IDs in links.

**Deployment.** Two environments if time allows: staging for testing, production for the demo. Environment variables hold the database URL and keys. Do not commit keys.

## 11. Data model

| Table | Key fields |
| --- | --- |
| buyers | id, plant\_name, contact\_name, phone, area, created\_at |
| suppliers | id, name, type (dealer, repair\_shop, factory), contact\_name, phone, area, categories\[\], verified\_at, verification\_note, avg\_response\_min, is\_sample |
| catalog\_parts | id, manufacturer, part\_number, part\_number\_norm, description, category, specs (jsonb), is\_sample |
| requests | id, token, buyer\_id, part\_text, manufacturer, part\_number, part\_number\_norm, quantity, needed\_by, machine\_ref, photo\_url, urgency, category, status, created\_at, first\_offer\_at, accepted\_at, received\_at, outcome, outcome\_reason |
| offers | id, token, request\_id, supplier\_id, status, condition (new\_sealed, new\_open, refurbished), part\_number\_confirmed, quantity\_available, unit\_price, delivery\_mode (pickup, delivery), ready\_by, photo\_url, notes, requested\_at, responded\_at |
| events | id, request\_id, offer\_id, type, actor (buyer, supplier, operator, system), payload (jsonb), at |

The events table is append-only. Every state change writes an event, and the metrics are computed from it.

## 12. Matching and ranking

**Step 1: identify the part.** Search the catalog by normalized part number first, then by trigram similarity on description. Exact manufacturer part number matches are primary. Near matches are shown as similar and flagged for buyer approval.

**Step 2: shortlist suppliers.** A simple score, starting weights are an assumption to be adjusted after the first requests:

> score = 0.4 × category and brand fit + 0.3 × past response speed + 0.2 × distance bucket + 0.1 × past confirmation accuracy

New suppliers with no history get a neutral score. The operator sees the top 5 and can change them.

**Step 3: offer ranking for the buyer.** Sort confirmed offers by ready-by time, then price. Show condition and distance bucket. Never hide a confirmed offer.

## 13. Endpoints (database functions or REST)

| Function | Purpose |
| --- | --- |
| create\_request(payload) | Create a request and return its token |
| get\_request\_by\_token(token) | Buyer view with offers and timeline |
| search\_parts(q) | Fuzzy catalog search |
| create\_offers(request\_id, supplier\_ids) | Operator sends to suppliers, returns links |
| get\_offer\_by\_token(token) | Supplier page data |
| submit\_offer\_response(token, payload) | Supplier confirms or declines |
| accept\_offer(request\_token, offer\_id) | Buyer accepts |
| close\_request(request\_token, outcome, reason) | Buyer or operator closes |
| log\_event(request\_id, type, payload) | Operator manual entries |
| metrics\_summary() | Aggregates for the demo and slides |

## 14. Screens

**Buyer: New request.** Single column. Part number and manufacturer at the top, a photo button, quantity and needed-by, contact details. Autocomplete suggests parts from the catalog.

**Buyer: Tracking.** Header with request summary and status chip. Timeline below. Offer cards appear as they arrive, each with a photo, price, ready-by and an Accept button. After acceptance: pickup details and a Received button, then Fitted or Not fitted.

**Supplier: Confirm.** Part details and deadline at the top. Two big buttons: Have it, Don't have it. Have it opens a short form (condition, quantity, price, ready-by, delivery mode, photo upload).

**Operator: Console.** Left: queue with urgency and age. Right: request detail, supplier shortlist with checkboxes and Send via WhatsApp buttons, offers table with manual entry, event timeline, outcome buttons, and a metrics tab.

## 15. Instrumentation and metrics

| Metric | Definition |
| --- | --- |
| Time to first confirmed offer (TTFC) | Request created to first confirmed offer |
| Time to accept | Request created to buyer acceptance |
| Time to receipt | Request created to buyer marks received |
| Fulfilment rate | Requests received within the buyer's needed-by time, divided by all requests |
| Confirmation accuracy | Confirmed offers whose physical item matched the confirmation, divided by confirmed offers collected |
| Technical acceptance | Parts marked Fitted divided by parts received |
| Supplier response time | Offer requested to responded |
| Buyer baseline | Buyer's stated usual time to source the same part, captured in the interview or at request time |

Capture the buyer baseline for every request so there is something to compare against. Report counts with the sample size (for example, 6 of 8 requests), never as market-wide percentages.

## 16. Trust, safety and legal

- **Excluded categories (blocked in the form):** safety-critical or regulated items such as pressure-relief devices, lifting and hoisting components, brakes and safety interlocks, and certified electrical protection. This is a starting list; review it with a maintenance engineer.
- **Exact-code rule.** Only exact manufacturer part numbers are treated as matches. Substitutes need written approval from the buyer's engineer.
- **New or original-packed parts only** in the demo and pilot. No refurbished safety parts.
- **Supplier checks.** Record business name, address, GST number if available, and a verification note before first use.
- **Role.** The team is a facilitator. The supplier is the seller of record. The platform holds no money in the demo. Before charging any fee, get a chartered accountant's view on GST and invoicing.
- **Terms.** A short disclaimer on every page: the demo uses sample data where marked, no sale is made through the app, and supplier warranty and returns are the supplier's terms.
- **Data.** Tell participants what is stored and why. Delete real contact details after the demo period unless they agree to keep them.

## 17. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| No real buyer agrees to a live test | Run a clearly labelled simulation with a teammate as buyer; present only real interview data as evidence |
| Dealers do not reply in time during the demo | Pre-agree a 30-minute window with 3 dealers; keep one teammate ready to play supplier and say so |
| Wrong or mismatched part | Exact-code rule, photo required, buyer-engineer approval for any similar part |
| Demo breaks on the day | Backup screen recording, seeded sample requests, phone hotspot, local copy of slides |
| Overbuilding | Feature freeze at the end of Day 3; use the cut line in section 18 |
| Photos fail on slow networks | Client-side compression, retry, and an operator manual-entry path |
| Buyer and supplier bypass the operator | Be honest that it is a validation risk; the pilot measures repeat usage |
| Evidence overstated | Show sample size on every number and mark sample data |

## 18. 4-day build plan

**Roles (Assumption: 3 people; merge them if you are fewer).** Dev: builds the app. Field: interviews, supplier agreements, live test requests. Pitch: slides, script, backup video.

| Day | Dev | Field | Pitch | Done when |
| --- | --- | --- | --- | --- |
| 1 | Repo, Supabase project, schema, seed import, request form, first deploy | 8–10 calls; log incidents; get 3–5 dealers to agree to confirm stock in the demo | Story, slide skeleton, buyer baseline questions | A request submitted on the deployed URL appears in the operator list |
| 2 | Operator console, supplier link page, WhatsApp link generator, offers table | Run 3–5 timed live or realistic requests, logging manually in a sheet if the app is not ready | Slides with interview evidence | One full loop works on staging |
| 3 | Buyer tracking, accept, received feedback, event log, metrics view, search; error states | Re-run requests through the app; collect photos | Numbers into slides; first full rehearsal; draft Q&A | Two clean end-to-end runs by someone other than the builder. Feature freeze at the end of the day |
| 4 | Bug fixes only, seed data check, final deploy | Confirm dealers are reachable at demo time | Record backup video, rehearse two more times, submit with a margin of at least a few hours | Submitted |

**Cut line, if you fall behind (drop in this order):** supplier ranking suggestion, fuzzy search, offer comparison view, realtime (use polling), buyer feedback screen (operator logs the outcome instead). Never cut the supplier confirm page, the buyer tracking page or the event log.

## 19. Test plan and fallbacks

**Checklist before the demo**

- Submit a request from a phone on mobile data. It appears in the operator queue.
- Supplier link opens without login, photo upload works on a mid-range phone.
- Accept, receipt and mismatch paths each run once.
- Tokens cannot be guessed and a buyer cannot see another buyer's request.
- Sample data is labelled. No real phone numbers are visible in the screens you share.
- Metrics view matches a manual count from the sheet.

**Fallbacks**

- A recorded run of the full flow, included in the submission.
- Pre-created sample requests in each state.
- A teammate playing supplier if no real dealer replies, announced as such.
- Screenshots in the slides for every screen.

## 20. Demo script and Q&A

**Script (about 4 minutes).**

1. Problem, with one real example from an interview (30 seconds).
2. Evidence: number of calls, incidents logged, typical time to source, with sample size (30 seconds).
3. Live flow: submit a request, show the supplier's confirmation with photo, accept, receive (2 minutes).
4. Result: timings from the test runs against the buyer baseline (30 seconds).
5. What is not proven and the next test (30 seconds).

**Likely questions and honest answers**

- *Why not IndiaMART or Moglix?* They are catalogues and marketplaces. The pain is urgent, confirmed stock near the plant. Generic marketplaces have struggled with thin margins, so the first version is a service tested on narrow part families.
- *How do you make money?* Not proven. The hypothesis is a fee per fulfilled urgent request or a retainer, to be tested with the pricing probe.
- *Is this scalable if it is manual?* The manual steps are deliberate for validation. Automation follows the repeated patterns the logs reveal.
- *What about wrong or fake parts?* Exact-code matching, photo evidence, new or original-packed only, and buyer engineer approval for substitutes.
- *Why would dealers reply quickly?* Qualified demand with part number, quantity and deadline. This is a hypothesis; supplier response time is a measured metric.
- *Will factories share stock with neighbours?* Unproven, so it is out of scope for the demo and a later test.

## 21. After the demo (weeks 1–4)

1. Grow to 15 or more interviews and 60 or more logged incidents.
2. Run 20–30 live requests with 3–5 plants in one pocket of the Pimpri-Chinchwad–Bhosari–Chakan belt.
3. Ask 3–4 dealers to pre-position the most repeated parts.
4. Test a fee per fulfilled request or a retainer.
5. Decide: managed service, dealer-side stock-confirmation tool, or stop.

## 22. Assumptions and open questions

- Team size and skills (I assumed 3 with one full-stack developer).
- Judging criteria and submission format (live demo, video, or both).
- Whether real supplier and plant details may appear in the demo, and whether consent is in place.
- Which pocket and 2–3 part families you will start with, chosen from your interview data.
- Whether the demo must run offline or on a specific platform.
- Comfort with the manual operations in the demo, and clear labelling of what is manual.

## Appendix A. Message templates

**To supplier:** Urgent part needed near \<area>: \<manufacturer> \<part number>, quantity \<n>, needed by \<time>. Please reply on this link with stock, price and a photo of the item: \<supplier link>

**To buyer, offer received:** We have a confirmed offer for \<part>: ₹\<price>, ready by \<time>, condition \<condition>. View and accept: \<tracking link>

**To other suppliers, closed:** The request for \<part> is now closed. Thank you for responding.

## Appendix B. Part-number normalization rules

1. Store the original text as typed.
2. Convert to uppercase and trim spaces.
3. Remove spaces, hyphens, slashes and dots for the normalized key.
4. Keep every prefix and suffix. Never drop letters such as seal or shield codes on bearings.
5. Never auto-merge two different normalized keys. Show near matches as similar and require buyer approval.
6. Keep the manufacturer as a separate field, because the same number can mean different parts across brands.
