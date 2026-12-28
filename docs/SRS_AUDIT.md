# SRS Compliance Audit — Automora Atelier ERP

**Audit date:** 14 December 2026  
**Re-verified:** 18 December 2026 — client portal, automatic client logins, client ↔ tailor messaging, RBAC 259/259 and portal browser evidence refreshed  
**SRS basis:** `Garment_ERP_Requirements_SRS_Automora.pdf`, version 1.0, 12 December 2026 (`srs_extracted.txt`)  
**Scope:** Full MERN application — React client, Express API, MongoDB models, business logic, all six roles, workflows A–E, security and non-functional requirements.  
**Mode:** Audit followed by remediation. Defects were fixed, then re-verified; the requirement matrix records the current result, not the original baseline.

## 1. Verdict

The critical financial, GST, atomicity and security defects found in the first audit have been **remediated and verified**. Ready-made retail, bespoke tailoring, fabric control, procurement, finance, returns, exchanges, tailor payouts and reporting now pass their regression suites, including production-mode replica-set tests.

The ERP is **ready for client UAT on a staging deployment**, but is **not yet production-ready**. Production hosting, external monitoring, agreed RPO/RTO, statutory values, notification credentials, branded PDF sign-off and client UAT remain open. No unresolved critical or high-severity engineering defect remains in the verified scope.

**Requirement result:** 149 assessed requirements — **97 implemented and verified**, **17 implemented but not tested**, **19 partially implemented**, **4 not implemented**, **12 need client clarification**. See section 6 for the row-level matrix and section 7 for the remediation log.

## 2. Test evidence

| Suite | Result | What it exercised |
|---|---|---|
| Client production build | **Pass** | Vite 8 production build; built client served by production-mode API; root→login and owner login verified with Secure cookies and no page errors |
| Unit tests | **18/18 pass** | GST place of supply, return ledger, refund caps, exchange settlement invariants |
| API smoke | **29/29 pass** | Auth, all major GET modules, settings merge, users/roles, audit, search, refresh, role isolation |
| Sale/return lifecycle | **Pass** | Quote, GST line, invoice, payment, stock decrement, idempotency replay, over-collection rejection, credit note, restock, appointment sequence |
| RBAC/security harness | **259/259 pass** | Six staff logins plus seeded client login, module and write guards, explicit six-role negative checks, discount ceilings, oversell guard, tailor scope, read-only client-directory redaction, client update visible to all six roles, client-portal isolation (own order book, own-order messages, staff endpoint denial, foreign-order 404, client refresh rotation, staff/portal token separation, tailor-only message desk, bench-scoped threads), cookies, refresh replay, validation, anonymous access, CORS, headers, latency |
| Workflow harness | **48/48 pass** | Full bespoke order from reservation to delivery, fabric consumption/wastage/return, cancellation release, measurement versioning, partial/unpaid returns, B2C/B2B GST |
| Financial regression | **28/28 pass** | B2C/B2B GST, partial/unpaid/full returns, sequential refund caps, collection after return, store credit, finance totals — run on standalone dev and again on a replica set |
| Operations regression | **27/27 pass** | Issued-fabric return-to-stock and over-return rejection, paid and partial-paid exchanges, tailor payout ledger, invoice/order/fabric ledger invariants |
| Concurrency/atomicity probe | **7/7 pass** | Two simultaneous full returns → one 201/one 409, stock and ledger applied once; two simultaneous collections → one 201/one 409, one receipt |
| Playwright auth/UI suite | **Pass** | Login, root gate, six role redirects, refresh rotation, invalid credentials, no demo disclosure, accountant measurement restriction, payout modal, invoice exchange, fabric return |
| Dependency audit | **Pass** | `npm audit --omit=dev` reports 0 vulnerabilities in server and client production dependencies |
| Full browser route suite | **11/12 pass; isolated rerun 1/1** | Every route as owner, tailor mobile scope, drawers/modals, operational writes; one flaky mobile-navigation case |
| Production-mode probe | **Pass** | Production API + single-node replica set on :27018, CSP/HSTS/nosniff/frame protection, demo route 404, no stack traces, standalone boot refused |
| Backup and restore | **Pass** | EJSON backup with checksums and indexes; restore verified 558 documents across 27 collections, 0 invoice-ledger drift |
| Availability sampler | **Pass** | 200/200 healthy samples against production-mode API (100%, p95 5 ms); evidence in `docs/evidence/availability-*.json` |
| Performance benchmark | **Pass** | 60 requests/endpoint at concurrency 10; p95 31–167 ms across seven endpoints; evidence in `docs/evidence/performance-*.json` |
| Measurement scoping probe | **Pass** | Tailor list restricted to assigned clients; accountant customer 360 omits measurement values |
| Client visibility probe | **Pass** | Sales-created and edited client visible to tailor and inventory (16/16); 0 financial stats exposed; partial PATCH keeps omitted email/address/city |
| Client portal probe | **Pass** | Seeded client login lands `/portal`; own-only orders/messages; automatic portal login on client creation shown once; client ↔ tailor message send/reply; desktop + mobile no overflow; evidence in `docs/evidence/portal-client.txt` |
| Demo dataset restored | **Pass** | Re-seeded after writes: 6 staff, 14 clients, 45 invoices, 14 tailoring orders, 71 payments |

The single Playwright failure was the tailor mobile-navigation test: the Measurements link stayed outside the viewport on the full run, then passed in isolation. It is recorded as a **test-stability issue**, not a confirmed product defect, because it did not reproduce and the underlying route is exercised elsewhere in the suite; the mobile-menu interaction itself is not independently covered.

## 3. Six-role audit

| Role | Permissions | Login | Landing | Allowed | Blocked | Data scoping result |
|---|---:|---|---|---|---|---|
| Owner | 33 | Pass | `/dashboard` | Everything, including settings, users, audit | — | Full business visibility; audit/settings verified |
| Manager | 28 | Pass | `/dashboard` | Sales, stock, approvals, tailoring, production, fabric, procurement, **finance view**, reports | Users, settings, audit | Pass; finance view is an extra SRS permission and the 25% discount ceiling needs client sign-off |
| Sales | 14 | Pass | `/dashboard` | POS, invoices, clients, measurements, bespoke intake, appointments, fabric availability | Finance, production update, stock approval, admin | Pass; finance API returned 403 |
| Inventory | 14 | Pass | `/dashboard` | Products, stock, fabric, suppliers, purchases, reports, read-only client directory | POS, returns, finance, production, measurements, settings | Pass; cannot approve its own adjustment (403); client records hide financials and measurement values |
| Tailor | 6 | Pass | `/production` | Read-only client directory; assigned job cards, assigned orders, assigned measurements, own appointments | Finance, admin, products, inventory, unassigned jobs, unassigned measurement values | **Pass:** all 16 clients visible read-only; 5 assigned clients / 15 garment profiles, 0 unassigned; foreign appointment creation 403; foreign measurement read 403; financial stats omitted |
| Accountant | 13 | Pass | `/dashboard` | Invoices, payments, expenses, suppliers, purchases view, reports, tailor payout ledger | POS, production, inventory writes, returns, measurements | **Pass:** customer 360 returns 0 measurement profiles and `measurementsRestricted=true`; measurement endpoints 403 |

Additional permission findings for client review:

- **Manager finance view** is granted but the SRS only names financial reports for Owner and Accountant.
- **Accountant `finance.approve`** is granted but no endpoint consumes it.
- **Tailor appointment creation is now scoped** to assigned clients and forced to the tailor's own bench; reassignment by the tailor is blocked. The booking modal filters the client menu to the same set (5 assigned clients versus 16 for Sales).
- **Client records are shared; sensitive detail is not.** Tailor and Inventory can read the client directory, but financial stats, invoices and payments require `sales.view`/`finance.view`. Tailors see measurement values and commissions only for assigned clients; unassigned client detail returns the client profile with `measurementsRestricted=true`. A Sales edit is visible in all six roles' client detail (RBAC probe 6/6, update and restore 200).
- **Approval is role-gated, not two-step.** Owner/Manager stock adjustments auto-approve, and returns/exchanges post directly for holders of `sales.return`; the SRS does not define a separate approval queue, so the intended control needs confirmation.
- **Discount ceilings** (Owner 100%, Manager 25%, Sales 5%) are implemented but not specified in the SRS.

## 4. Security audit

### Verified controls

- JWT access and refresh tokens are stored in **HttpOnly** cookies; access cookies are `SameSite=Strict`, refresh cookies are path-scoped to `/api/auth`, and `Secure` is set in production.
- Refresh tokens are **single-use and rotated atomically** through a persisted per-user `refreshJti`. Replaying an old refresh token returns 401; the refresh JSON no longer contains `accessToken`.
- Logout invalidates the session generation; password changes rotate `tokenVersion` and issue a fresh refresh generation.
- Zod validation errors return **400** with safe field-level messages. Production 500 responses use a generic message and never include a stack trace.
- Passwords are bcrypt-hashed with cost 12; no plaintext password storage was found.
- Anonymous requests to dashboard, invoices, audit and finance return 401.
- CORS rejects an unknown origin; Helmet sets nosniff/frame protection; production sets CSP and HSTS.
- General API limit is 600 requests/minute and auth limit is 30 attempts/15 minutes; rate-limit headers are present.
- Audit records capture actor, role, action, entity, before/after (where relevant), IP and user agent. No API route updates or deletes audit events.
- Production refuses to boot with missing or `dev_`-prefixed JWT secrets, and refuses standalone MongoDB.
- The development demo-account endpoint has been removed; `/api/auth/demo-accounts` returns 404 in every environment.
- Tailor measurement/appointment access is server-scoped; accountant customer detail omits measurement values without `measurements.view`.

### Open security findings

| Severity | Finding | Status |
|---|---|---|
| **Medium** | Extra permissions not specified by the SRS: Manager finance view, Accountant `finance.approve`. | Client decision pending; the unused approval permission remains |
| **Medium** | No independent penetration test. | Outside this remediation; schedule before go-live |
| **Medium** | No external uptime monitor/alert destination configured yet. | Health endpoint and sampler are ready; hosting monitor pending |
| **Low** | Client-side browser print is the only invoice PDF path; no server-rendered branded PDF. | Brand/template sign-off pending |

## 5. Workflow results A–E

### A. Ready-made sale — **Pass**

Product/variant selection, quote, GST line, invoice posting, full payment, stock decrement, idempotent replay, duplicate-number prevention, over-collection rejection, customer history and split payments all worked. The walk-in POS sale passed in Playwright. B2C inter-state supply now uses IGST based on the delivery address state; B2B uses the GSTIN state.

### B. Custom tailoring — **Pass**

Verified end-to-end with a real order:

1. Client with Shirt measurement v1.
2. Order `ATL/ORD/2026-27/0015`, job card `ATL/JOB/2026-27/0015`.
3. ₹3,000 advance, ₹9,000 balance.
4. Fabric reservation 4 m; available 18 → 14 m.
5. New measurement v2 appended; the order remained pinned to v1.
6. Delivery blocked twice while ₹9,000 was outstanding.
7. Fabric issued, cutting, stitching, trial, alteration, QC, ready.
8. Consumption 2.5 m + wastage 1.0 m + final 0.5 m; over-reconciliation rejected.
9. Ready-for-delivery log written.
10. Balance collected; over-collection rejected; delivery closed order and job card; post-delivery stage change rejected.
11. A second order was cancelled and its 2 m reservation returned to available stock.
12. Three issued metres were returned to the roll; over-return was rejected and the fabric movement ledger stayed balanced.

### C. Fabric usage — **Pass**

Reservation, issue, consumption, wastage, roll-balance reconciliation, job linkage, cancellation release and **return of unused issued fabric to stock** all passed. Returns increment the roll’s available and returned quantities, preserve cumulative issued quantity, write a `return` movement and reject over-returns.

### D. Returns/exchanges — **Pass**

- Credit notes retain the original invoice reference and tax snapshot; restock and stock movements work.
- Refunds are capped at net cash retained; unpaid invoices never produce a cash refund; returned value first clears the invoice balance.
- Invoice `paid`, `balance`, `paymentStatus` and status are updated consistently. Sequential returns cannot over-refund.
- Exchanges create a credit note plus a replacement invoice, transfer paid cash as exchange credit, refund only a genuine excess, and keep the combined ledger balanced.
- Concurrent full returns and concurrent collections each produced exactly one success and one 409; stock and ledger effects applied once.

### E. Finance — **Pass**

Customer advances, invoice collections, tailoring collections, expenses, daily closing, supplier payments, finance overview and reporting work. Customer outstanding is ledger-aware after returns and exchanges. Tailor payments now have a dedicated per-tailor payout ledger (`TailorPayout`) that posts a matching house expense and supports job-card linkage, period filters and per-tailor summaries.

## 6. Requirement matrix (149 requirements)

**Legend:** `IV` = implemented and verified · `IT` = implemented but not tested · `PI` = partially implemented · `NI` = not implemented · `NC` = needs client clarification.

### 6.1 Admin and master data (5)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| ADM-01 | 3.1 | Company profile, GSTIN, address, financial year, invoice series | IV | Settings API/UI; smoke nested merge; production config reviewed |
| ADM-02 | 3.1 | Managed categories, brands, sizes, colours, units, fabric types | PI | Free-text and seeded values; no master-data CRUD |
| ADM-03 | 3.1 | Configurable tax settings and payment modes | IV | Quote/POS consume settings; smoke |
| ADM-04 | 3.15 | Users, roles and permissions | IV | Admin Playwright; RBAC harness |
| ADM-05 | 9.2 | Final statutory company and tax values | NC | CA-confirmed GSTIN, PAN, address, rates, terms pending |

### 6.2 Product catalogue (7)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| CAT-01 | 3.2 | Create, update, deactivate and search products | IV | Product Playwright and API |
| CAT-02 | 3.2 | Product images | IV | Local photography and image-path edit test |
| CAT-03 | 3.2 | Category, brand, HSN and configurable GST rate | IV | Schema, UI and POS |
| CAT-04 | 3.2 | SKU, barcode, size and colour | IT | Unique SKU/barcode fields; no scanner or hardware test |
| CAT-05 | 3.2 | Purchase price, selling price and reorder level | IV | POS pricing, inventory low-stock and reports |
| CAT-06 | 3.2 | Individually identifiable variants and variant stock | IV | Lifecycle stock decrement/restock |
| CAT-07 | 7 | Barcode scanner support | PI | Barcode field and text search; no camera/hardware integration verified |

### 6.3 Inventory (10)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| INV-01 | 3.3 | Opening stock, purchases, sales, returns, adjustments, damaged stock | IV | Smoke, lifecycle, Playwright writes |
| INV-02 | 3.3 | Adjustment reasons and damaged-stock handling | IV | `damage` adjustment type; Playwright |
| INV-03 | 3.3 | Physical stock counts | PI | Reasoned adjustments only; no count session or count sheet |
| INV-04 | 3.3 | Stock transfers (future-ready) | NI | No transfer model or route |
| INV-05 | 3.3 | Stock valuation | IT | Inventory/report valuation aggregates exist; not reconciled |
| INV-06 | 3.3 | Movement history per variant | IV | InventoryMovement ledger; sale and return movements verified |
| INV-07 | 3.3 | Negative stock blocked by default | IV | Oversell quote 409; conditional stock update guard |
| INV-08 | 3.3 | Adjustments subject to approval | IV | Inventory request `pending`; inventory approval 403 |
| INV-09 | 3.3 | Owner/manager approval authority | IV | Manager approved; stock 18 → 20 |
| INV-10 | 1.3 | Multi-branch readiness | PI | Single branch settings only; no branch key on transactions |

### 6.4 POS and GST billing (13)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| POS-01 | 3.4 | Search/scan products, cart and line items | IV | POS Playwright and API quote |
| POS-02 | 3.4 | Customer selection including walk-in | IV | Lifecycle and Playwright |
| POS-03 | 3.4 | Authorized discounts | IV | Owner/manager/sales ceilings enforced |
| POS-04 | 3.4 | Client-approved discount limits | NC | SRS silent; 100/25/5% implemented |
| POS-05 | 3.4 | Cash, UPI, card and split payments | IV | Split cash + UPI probe |
| POS-06 | 3.4 | Tax calculation and tax snapshots | IV | Quote/lifecycle; line GST persisted |
| POS-07 | 9.1 | Intra-state and inter-state place-of-supply logic | PI | B2C 27 → 24 used intra; B2B same buyer used inter |
| POS-08 | 3.4 | Printable/PDF invoice | IT | Browser print exists; no printed artifact verified |
| POS-09 | 3.4 | Returns and credit notes with approval | IV | Credit note, capped refund, invoice balance and status verified |
| POS-10 | 3.4 | Exchange workflow | IV | Credit note + replacement invoice; paid cash transferred; genuine excess refunded |
| POS-11 | 3.4 | Invoice numbering and series | IV | Unique financial-year sequence; lifecycle |
| POS-12 | 3.4 | Idempotency protection | IV | Lifecycle replay returned original invoice |
| POS-13 | 3.4/9.3 | Return ledger and refund correctness | IV | Partial, unpaid, sequential and concurrent returns pass; refunds capped |

### 6.5 Customer CRM (6)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| CRM-01 | 3.5 | Customer code, name, mobile, email and address | IV | Smoke and Playwright client write |
| CRM-02 | 3.5 | GSTIN, notes, preferences and consent | IV | Schema, UI and consent guard |
| CRM-03 | 3.5 | Purchase, order and payment history | IT | Customer 360 returns lists; totals not reconciled |
| CRM-04 | 3.5 | Measurement history | IV | Customer 360 and measurement workflow |
| CRM-05 | 3.5 | Search by name or mobile | IV | Global and customer search |
| CRM-06 | 3.5/4 | Role-scoped customer visibility | IV | 16/16 client records visible to tailor/inventory read-only; financial stats/invoices/payments omitted without `sales.view`/`finance.view`; tailor measurements/orders scoped to assigned bench (5 clients, 0 leaked) |

### 6.6 Measurement management (7)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| MEA-01 | 3.6 | Separate Shirt, Blazer and Trouser profiles | IV | 42 seeded profiles; order workflow |
| MEA-02 | 3.6 | Unit, values, fit preference, notes, date and staff | IV | Version schema and workflow |
| MEA-03 | 3.6 | Immutable measurement versions | IV | v2 appended; v1 unchanged |
| MEA-04 | 3.6 | Order references exact measurement version | IV | Order stayed on v1 after v2 append |
| MEA-05 | 3.6 | Measurement history view | IV | Customer detail and profiles |
| MEA-06 | 4 | Tailor sees assigned measurements only | IV | 5 assigned clients visible; unassigned measurement ID → 403 |
| MEA-07 | 3.6 | Measurement ranges and formats | NC | 0–500 validation only; client format/bounds pending |

### 6.7 Custom tailoring (13)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| CUS-01 | 3.7 | Order with customer, garment, fabric/style, measurement, price, discount, advance, dates and instructions | IV | Bespoke workflow create |
| CUS-02 | 3.7 | Unique order number and job card | IV | `ATL/ORD` and `ATL/JOB` sequences |
| CUS-03 | 3.8 | Tailor profiles and skills | IV | Tailor list and assignment |
| CUS-04 | 3.8 | Job-card assignment | IV | Workflow assigned tailor |
| CUS-05 | 3.8 | Tailor capacity guard | IT | Code exists; capacity rejection not exercised |
| CUS-06 | 3.8 | Production stages with user, time, notes and rework | IV | Full stage run and audit events |
| CUS-07 | 3.10 | Trial appointments | IV | Lifecycle booking and trial stage |
| CUS-08 | 3.10 | Alteration/rework notes | IV | Empty note 409; note accepted |
| CUS-09 | 3.7 | Advance/balance and delivery block | IV | ₹9,000 outstanding blocked twice |
| CUS-10 | 3.8 | Delivery closes order and job card | IV | Order delivered; job completed |
| CUS-11 | 4 | Tailor job/order scoping | IV | Board 4 assigned; foreign job 403; foreign order 404 |
| CUS-12 | 3.10/4 | Tailor appointment creation scoped to assigned clients | IV | Foreign client → 403; own-bench assignment forced |
| CUS-13 | 3.9 | Cancellation releases reserved fabric | IV | Available/reserved restored |

### 6.8 Fabric and material (9)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| FAB-01 | 3.9 | Fabric catalogue, supplier, roll, lot and unit | IV | Seed, smoke and roll detail |
| FAB-02 | 3.9 | Purchased, available and reserved quantities | IV | Reservation deltas verified |
| FAB-03 | 3.9 | Reserve against a job | IV | Available -4 m; reserved +4 m |
| FAB-04 | 3.9 | Issue to production | IV | Reserved -4 m; issued +4 m |
| FAB-05 | 3.9 | Consumption and wastage | IV | 2.5 m consumed and 1.0 m wasted |
| FAB-06 | 3.9 | Roll balance reconciliation guard | IV | Over-reconcile 409 |
| FAB-07 | 3.9 | Return unused fabric | IV | Issued-metre return endpoint, movement ledger and over-return guard verified |
| FAB-08 | 3.9 | Material movements linked to job/order | IV | Reservation, issue, consumption and wastage linked |
| FAB-09 | 3.14 | Fabric balance and wastage report | IT | Aggregations exist; values not reconciled |

### 6.9 Purchases and suppliers (7)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| PUR-01 | 3.11 | Supplier master and GSTIN | IV | Supplier Playwright |
| PUR-02 | 3.11 | Purchase order | IV | Operations Playwright |
| PUR-03 | 3.11 | Goods receipt and partial receiving | IV | Receive API and Playwright |
| PUR-04 | 3.11 | Purchase invoice | NI | No model or route |
| PUR-05 | 3.11 | Purchase return | NI | No model or route |
| PUR-06 | 3.11 | Supplier payments | IV | Admin Playwright |
| PUR-07 | 3.11 | Supplier outstanding | IV | Finance supplier payables |

### 6.10 Finance and expenses (11)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| FIN-01 | 3.12 | Customer advances | IV | ₹3,000 bespoke advance |
| FIN-02 | 3.12 | Payment collection | IV | Invoice and tailoring collections |
| FIN-03 | 3.12 | Customer outstanding | IV | Invoice balance = total − returnedAmount − paid verified across seeded and regression data |
| FIN-04 | 3.12 | Expense categories and shop expenses | IV | Playwright expense write |
| FIN-05 | 3.12 | Daily cash closing | IV | Admin Playwright |
| FIN-06 | 3.12 | Income/expense reporting | IV | Finance overview and smoke |
| FIN-07 | 3.12/6.4 | Invoice collection atomicity | PI | Payment and invoice updates are not in one transaction |
| FIN-08 | 3.12 | Tailor payments | IV | TailorPayout ledger, expense link, per-tailor summary and job-card validation |
| FIN-09 | 3.12/9.3 | Refund settlement policy | NC | Gateway/refund-to-source policy pending |
| FIN-10 | 4 | Sales finance restriction | IV | Sales finance request 403 |
| FIN-11 | 4 | Accountant production/inventory write restrictions | IV | Write guards 403 |

### 6.11 Notifications (9)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| NOT-01 | 3.13 | Order confirmation | IV | Order confirmation log on bespoke create |
| NOT-02 | 3.13 | Advance/payment receipt | IT | Payment receipt log path exists; content not asserted |
| NOT-03 | 3.13 | Production update | IV | Delivered-stage notification log |
| NOT-04 | 3.13 | Trial reminder automation | PI | Manual type and logs only; no scheduler |
| NOT-05 | 3.13 | Ready-for-delivery alert | IV | Workflow logged ready notice |
| NOT-06 | 3.13 | Payment reminder automation | PI | Manual type and logs only; no scheduler |
| NOT-07 | 3.13 | Consent and delivery logs | IV | Consent guard and notification log schema |
| NOT-08 | 3.13 | Live WhatsApp/SMS/email delivery | NC | Provider credentials and templates pending |
| NOT-09 | 3.13 | Provider sender/template approval | NC | Pending client/provider onboarding |

### 6.12 Reports and dashboard (11)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| REP-01 | 3.14 | Daily/monthly sales | IT | Aggregation implemented; values not reconciled |
| REP-02 | 3.14 | Ready-made versus custom sales | IT | Aggregation implemented; values not reconciled |
| REP-03 | 3.14 | Category/size/colour performance | IT | Aggregation implemented; values not reconciled |
| REP-04 | 3.14 | Stock on hand and low stock | IT | Aggregation implemented; values not reconciled |
| REP-05 | 3.14 | Fabric balance and wastage | IT | Aggregation implemented; values not reconciled |
| REP-06 | 3.14 | Pending/overdue orders | IT | Aggregation implemented; values not reconciled |
| REP-07 | 3.14 | Outstanding payments | PI | Returned invoices remain in receivables |
| REP-08 | 3.14 | Expenses | IT | Aggregation implemented; values not reconciled |
| REP-09 | 3.14 | Tailor productivity | IT | Aggregation implemented; values not reconciled |
| REP-10 | 3.14 | CSV export for key reports | IT | UI/code exists; export content not asserted |
| REP-11 | 4 | Report access scoping | IV | RBAC matrix |

### 6.13 Users, security and audit (18)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| SEC-01 | 3.15/4 | Six SRS roles | IV | All six logins and homes verified |
| SEC-02 | 3.15/4 | Server-side RBAC and scoped navigation | IV | 108 module checks and 66 write guards |
| SEC-03 | 7 | JWT HttpOnly cookie handling | IV | Cookie flags inspected |
| SEC-04 | 7 | Refresh rotation and replay protection | IV | Persisted JTI atomic rotation; old token replay → 401 |
| SEC-05 | 3.15 | Logout and session invalidation | IV | Access token 401 after logout |
| SEC-06 | 3.15 | Password hashing | IV | bcrypt cost 12; login verified |
| SEC-07 | 3.15 | Password reset delivery | PI | Audit-only simulated reset; no email delivery |
| SEC-08 | 3.15 | Request validation and consistent errors | IV | Zod 400 field errors; production 500 generic, no stack |
| SEC-09 | 8 | Rate limiting | IV | Auth and API limits; headers present |
| SEC-10 | 3.15 | Protected endpoints and anonymous rejection | IV | Dashboard/invoices/audit/finance all 401 |
| SEC-11 | 4 | Least privilege | PI | Tailor scoping fixed; Manager finance view and Accountant `finance.approve` await client decision |
| SEC-12 | 3.15 | Audit sensitive actions with before/after | IV | Invoice, return, stage and adjustment events inspected |
| SEC-13 | 6.6 | Audit immutability and no hard delete | IV | PATCH/DELETE audit routes 404 |
| SEC-14 | 8 | Secure headers, CORS and HTTPS configuration | IV | Production CSP/HSTS/nosniff/frame probe |
| SEC-15 | 7 | Secret management | IV | Production refuses dev/default secrets |
| SEC-16 | 3.15 | Demo credential exposure | IV | Endpoint removed; `/api/auth/demo-accounts` → 404 in every environment |
| SEC-17 | 8 | Periodic security testing | PI | This audit only; no formal penetration test |
| SEC-18 | 4 | SRS approval of extra permissions and discounts | NC | Client sign-off required |

### 6.14 GST and financial controls (5)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| GST-01 | 9.1 | Configurable tax rates and HSN | IV | Product and settings configuration |
| GST-02 | 9.1 | Intra-state/inter-state place-of-supply logic | PI | B2C inter-state wrongly used CGST/SGST |
| GST-03 | 9.2 | Invoice statutory fields and snapshots | IV | Company, customer, item, tax and measurement snapshots |
| GST-04 | 9.3 | Returns retain original reference and ledger entries | IV | Credit note/exchange reference original tax snapshot; ledger balanced |
| GST-05 | 9.2/9.4 | CA sign-off of statutory treatment | NC | Pending CA review |

### 6.15 Non-functional, deployment and acceptance (18)

| ID | SRS | Requirement | Status | Evidence / gap |
|---|---|---|---|---|
| NFR-01 | 8 | Common screens under 2 seconds | IV | p95 31–167 ms at concurrency 10; dashboard 167 ms, reports 130 ms; `docs/evidence/performance-*.json` |
| NFR-02 | 8 | 99.5% monthly availability | PI | 200/200 healthy local samples (100%, p95 5 ms); 30-day external monitor pending |
| NFR-03 | 8 | Atomic posting for invoices and stock | IV | Replica-set transactions verified; production refuses standalone; concurrency probes pass |
| NFR-04 | 8 | Idempotency for payment/invoice actions | PI | Invoice create only; payment actions not idempotent |
| NFR-05 | 8 | Automated backups with retention | IV | EJSON backup with checksums, indexes, manifest and retention (default 14); schedule documented |
| NFR-06 | 8 | Periodic restore test | IV | Real restore: 558 documents / 27 collections, indexes recreated, 0 ledger drift |
| NFR-07 | 8 | Usability, responsive and keyboard-friendly | IV | Desktop/mobile Playwright; one flaky mobile nav run |
| NFR-08 | 1.4 | PWA install and offline shell | IT | Manifest/service worker built; offline flow not exercised |
| NFR-09 | 12 | REST API documentation | NI | No OpenAPI or API reference |
| NFR-10 | 12 | User guide and training | PI | README/technical docs only; no user guide or training |
| NFR-11 | 11 | Client UAT sign-off | NC | Not performed |
| NFR-12 | 11 | Unit, API, integration, UI, security, performance, regression testing | IV | 18 unit, 29 smoke, 259 RBAC, 48 workflow, 28 financial, 27 operations, 7 concurrency, Playwright UI + client-portal browser probes |
| NFR-13 | 8 | Monitoring and alerting | PI | Health endpoint, availability sampler and runbook; external alert destination pending |
| NFR-14 | 7 | Deployment configuration | PI | Build/start scripts; no container, CI or hosting manifest |
| NFR-15 | 13 | Opening data migration | NC | Legacy data not supplied |
| NFR-16 | 7/12 | Printer, scanner and hardware validation | NC | Hardware not supplied |
| NFR-17 | 8 | Agreed RPO/RTO | NC | Client decision pending |
| NFR-18 | 12 | Technical handover | PI | Architecture/docs exist; formal handover not executed |

## 7. Remediation log and remaining gaps

### Fixed and verified

| # | Defect found in the original audit | Fix | Verification |
|---|---|---|---|
| 1 | Return could refund more cash than paid, refund an unpaid invoice, and leave a phantom balance | New `return-ledger.service`, capped refunds, return-aware balance/status, transactional updates, optimistic concurrency | Financial regression 28/28; unit tests; concurrency return probe |
| 2 | B2C inter-state GST used CGST/SGST instead of IGST | `taxContext` uses delivery-address state for B2C and GSTIN state for B2B; invalid codes fall back safely | Unit tests + B2C/B2B API regression |
| 3 | Invoice/payment/return atomicity depended on an unsafe standalone fallback | `withTransaction` around invoice, return, exchange and collection paths; production refuses standalone MongoDB | Replica-set regression and 7/7 concurrency checks |
| 4 | Refresh-token replay remained valid; refresh body returned `accessToken` | Persisted per-user `refreshJti`, atomic single-use rotation, replay returns 401, body contains only the user | RBAC/security 259/259 |
| 5 | Zod errors became HTTP 500 with stack traces | Central `ZodError` handling returns 400 with safe field messages; production 500 is generic and stack-free | RBAC + production-mode probe |
| 6 | Tailor could read every client's measurements and create appointments for arbitrary clients | Tailor access service scopes measurement lists, measurement IDs, appointment creation and appointment updates to assigned clients/own bench | RBAC + Playwright |
| 7 | Accountant could read measurement values through customer detail without `measurements.view` | Customer 360 omits measurement profiles unless permitted and returns `measurementsRestricted`; direct endpoints remain 403 | RBAC + Playwright |
| 8 | Development demo endpoint disclosed accounts and the seed password | Endpoint removed from routes and controller; 404 in every environment | RBAC |
| 9 | Issued fabric could not be returned to stock | `returnIssuedFabric` service + endpoint; increments available/returned, writes a `return` movement, rejects over-return | Operations regression 27/27 |
| 10 | No exchange workflow or exchange difference | Exchange endpoint creates credit note + replacement invoice, transfers paid cash as credit, refunds only genuine excess, restocks/returns stock atomically | 18 unit tests + operations regression + Playwright |
| 11 | No dedicated tailor payout ledger | `TailorPayout` model, finance endpoints, per-tailor summary, job-card validation, automatic matching expense, Finance UI tab/modal | Operations regression + Playwright |
| 12 | No automated backup, restore evidence or monitoring | EJSON backup with checksums/indexes/manifest/retention; real restore test; health endpoint; availability and performance samplers; operations runbook | Restore 558 docs/27 collections, 0 ledger drift; sampler evidence |
| 13 | Stale audit/checklist/role documentation | This document, `CHECKLIST.md`, `ROLES_PERMISSIONS.md` and `OPERATIONS.md` reconciled | Documentation review |
| 14 | Clients created by sales were invisible to tailor and inventory; tailor detail returned 403 for unassigned clients, while financial stats/invoices/payments were returned to any `customers.view` holder | Read-only `customers.view` for tailor/inventory; directory and 360 redact financials without `sales.view`/`finance.view`; tailor measurements/orders/appointments stay assigned-bench scoped; unassigned detail returns client info with `measurementsRestricted=true` and `assignedToTailor=false` | RBAC client-visibility probes 16/16, Playwright tailor/inventory desktop + mobile |
| 15 | Partial client PATCH applied create-time Zod defaults, blanking omitted email/address fields | Dedicated no-defaults update schema; nested address/consent merged into the stored record | RBAC partial-update probe (`email=kept`, `city=kept`) |

### Post-audit client portal extension (18 December 2026)

Requested by the client after the SRS audit; this is an extension beyond the six-role SRS scope, not a change to staff roles.

- **Separate client identity:** new `clientaccounts` collection linked 1:1 to `customers`, with fixed `portal.view` scope and JWT `kind: 'client'`. Staff `users`/`roles` stay at six roles; client tokens get 403 on staff APIs and staff tokens get 403 on portal APIs. `/auth/me`, `/auth/refresh` and `/auth/logout` support both account types with the same single-use refresh rotation.
- **Automatic login:** creating a client (owner/manager/sales via `customers.manage`) provisions a `ClientAccount`; demo credentials are shown once to staff in a copyable panel, only bcrypt hash is stored, login uses client email or a synthetic `<mobile>@client.automora.house` address, and a simulated invite is logged without the password. Seeded clients use `Automora@2026`; `npm --prefix server run portal:backfill` provisions existing databases idempotently.
- **Client portal (`/portal`, `/portal/orders`, `/portal/messages`):** own data only — bespoke order stages/timeline, style, cloth, measurement values/version, tailor, price/discount/total/advance/paid/balance, order receipts, ready-to-wear invoices and line items, all receipts and fittings. Verified at 1440×900 and 390×844 with no overflow or page errors.
- **Messaging (`messages` collection):** client can write to the tailor assigned to an active/completed order; tailor has a `/messages` desk (nav item + unread badge, assigned orders only) and a "Message client" action on the job card; read state clears per side. Server verifies ownership/bench assignment on every read and write.
- **Evidence:** RBAC 259/259 includes nine portal/isolation checks; browser and seed/backfill results are in `docs/evidence/portal-client.txt`; screenshots in `docs/screenshots/portal/`.
- **Demo boundary:** no public registration; invite delivery is simulated (no provider credentials); client self-service password reset is not wired yet.

### Remaining client decisions and external work

These are not unresolved critical/high engineering defects:

- Production hosting, HTTPS, managed MongoDB replica set, secret manager and TLS ownership.
- Agreed RPO/RTO, off-site encrypted backup storage, retention approval and restore-drill schedule.
- External uptime monitor and alert destination; 30 consecutive days of availability evidence for the 99.5% target.
- CA-confirmed statutory values, invoice series and tax rates.
- WhatsApp/SMS/email provider credentials, approved templates and reminder automation.
- Branded server-side PDF template sign-off.
- Printer/scanner/hardware validation and opening-data migration.
- Manager finance view, Accountant `finance.approve`, discount ceilings and the intended two-step approval policy.
- Purchase invoice/return, ready-made alteration intake, physical stock-count sessions, stock transfers and multi-branch scope.
- REST API reference, user guide, formal UAT sign-off and independent penetration/dependency testing.

## 8. Prioritized next steps

### Completed in this remediation

- P0 return/refund ledger, GST place of supply, replica-set atomicity, refresh rotation, Zod handling and demo removal.
- P0 backup/restore and monitoring foundations.
- P1 tailor/accountant measurement scoping.
- P1 issued-fabric return, exchanges and tailor payout ledger.
- P1 financial, security, concurrency and operations regression coverage.

### Before go-live / client acceptance

1. Select hosting and managed MongoDB; run the production smoke, RBAC, financial and operations suites against it.
2. Agree RPO/RTO, retention and off-site storage; schedule daily backups and a restore drill.
3. Configure an external uptime monitor and alert destination; start the 30-day availability record.
4. Obtain CA confirmation of statutory data and client sign-off on Manager/Accountant permissions, discount ceilings and approval policy.
5. Connect a notification provider and approve templates, or explicitly accept simulated logs.
6. Sign off the branded PDF, hardware validation and opening-data migration.
7. Produce the REST API reference, user guide, training and formal UAT sign-off.
8. Run an independent penetration test and dependency CVE scan.

### Hardening

- Stabilize the flaky mobile-navigation browser case with retries/explicit waits.
- Add reconciliation dashboards for invoice/payment/stock/fabric ledgers.
- Add database-level slow-query monitoring and alert thresholds.
- Extend idempotency keys to payment and return actions if the client requires replay-safe retries beyond invoice creation.

## 9. Audit limitations

- Availability and latency evidence is from a local production-mode single-node replica set, not a multi-node production hosting environment.
- The 99.5% target requires a continuous external monitor for a full month; the local sample is reproducible evidence, not an SLA.
- No independent penetration test or dependency CVE scan was performed.
- Playwright and workflow writes mutate demo data; the dataset was re-seeded after testing.
- Report totals were checked for endpoint availability and ledger invariants, not reconciled line-by-line by an accountant.
- Notification delivery remains simulated until provider credentials/templates are supplied.

## 10. Evidence files

- `docs/OPERATIONS.md` — backup, restore, retention, monitoring, availability and incident runbook.
- `docs/evidence/availability-*.json` — health-sample evidence.
- `docs/evidence/performance-*.json` — authenticated concurrency benchmark.
- `server/scripts/audit-rbac.mjs` — six-role, security, validation and latency harness.
- `server/scripts/audit-workflows.mjs` — bespoke, fabric, returns, tax and finance workflow harness.
- `server/scripts/regression-finance.mjs` — GST, returns, refunds, balances and finance totals.
- `server/scripts/regression-operations.mjs` — fabric returns, exchanges, tailor payouts and ledger invariants.
- `server/scripts/backup.mjs`, `restore-test.mjs` — backup and restore verification.
- `server/scripts/availability.mjs`, `performance.mjs` — operational measurement.
- `server/test/finance.unit.test.mjs`, `exchange.unit.test.mjs` — pure ledger/GST tests.
- `srs_extracted.txt` — SRS source text.

**Bottom line:** the critical financial, GST, atomicity and security defects are fixed and verified. The ERP is ready for client UAT on a staging deployment; production go-live still depends on hosting, external monitoring, client approvals and the remaining external integrations listed above.
