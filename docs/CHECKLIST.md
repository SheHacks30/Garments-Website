# SRS Requirement Checklist

**Verified:** 15 December 2026  
**Authority:** [`SRS_AUDIT.md`](./SRS_AUDIT.md) is the requirement-by-requirement result and remediation log. This page is the implementation checklist and test index.

Legend: `[x]` implemented and verified in the current remediation · `[~]` implemented but not fully verified, or partial · `[ ]` not implemented / client or external input required.

## 1. Admin and master data

- [x] Company profile, GSTIN, address, financial year, invoice series
- [x] Configurable tax settings and payment modes
- [x] Users, six roles and permission enforcement
- [~] Managed category/brand/size/colour/unit/fabric-type masters — seeded/free-text, no full CRUD
- [ ] Final statutory company/tax values — **client/CA input**

## 2. Product catalogue

- [x] Create, update, deactivate, search
- [x] Category, brand, HSN, configurable GST rate
- [x] SKU, barcode, size, colour, purchase/selling price, reorder level
- [x] Individually identifiable variants and stock per variant
- [x] Local product photography and pending-image fallback

## 3. Inventory

- [x] Opening stock and purchases via goods receipt
- [x] Sales decrement and return restock
- [x] Adjustments with approval; inventory cannot approve its own request
- [x] Damaged-stock handling and reason codes
- [x] Negative stock blocked by default
- [x] Per-variant movement history and low-stock alerts
- [~] Stock valuation aggregations — implemented, not reconciled line-by-line
- [ ] Physical stock-count session/count sheet — only reasoned adjustments
- [ ] Stock transfers — future/multi-branch scope

## 4. POS and GST billing

- [x] Product search, barcode entry, line items, authorised discounts
- [x] GST calculation and tax snapshot
- [x] B2C inter-state uses delivery-address state and IGST
- [x] B2B place of supply uses GSTIN state
- [x] Cash/UPI/card/split payments; over-collection rejected
- [x] Invoice numbering and invoice-create idempotency
- [x] Atomic invoice/payment writes on a replica set; production refuses standalone MongoDB
- [x] Returns and credit notes linked to the original invoice and tax snapshot
- [x] Refunds capped at net cash retained; unpaid invoices issue no cash refund
- [x] Invoice balance/payment status updated by returns
- [x] Exchange workflow with credit note, replacement invoice and difference settlement
- [~] Payment/return idempotency keys beyond invoice creation — not implemented; concurrency is guarded by transactions/versioning
- [ ] Branded server-side PDF — browser print-to-PDF available; template sign-off pending

## 5. CRM

- [x] Customer code/name/mobile/email/address, GSTIN, notes, preferences, consent
- [x] Purchase, measurement, order and payment history
- [x] Search by name/mobile/code
- [x] Customer 360
- [x] Read-only client directory for tailor and inventory; contact details, preferences and notes visible to every role
- [x] Financial stats, invoices and payments server-redacted without `sales.view`/`finance.view`
- [x] Tailor measurement/order visibility limited to assigned clients while the client directory stays readable
- [x] Client create/edit invalidates client, measurement and dashboard caches immediately
- [x] Partial client updates preserve omitted fields (no create-time defaults on PATCH)
- [x] Client updates propagate to all six roles (RBAC probe updates a note, confirms 6/6 views, restores it)
- [x] Accountant customer 360 omits measurement values without `measurements.view`
- [x] Automatic client portal login created with every new client (owner/manager/sales); one-time demo password panel, bcrypt-stored, simulated invite logged
- [x] Separate `ClientAccount` auth (JWT kind=client) on shared `/login`; client lands `/portal`, staff/portal APIs reject each other's tokens (403)
- [x] Portal overview: commissions in motion, stage progress, tailor, account value/paid/outstanding, unread messages, upcoming fittings, past orders
- [x] Portal order book: every bespoke detail — style, cloth, measurement values/version, job-card stage timeline, price/discount/total/advance/paid/balance, order receipts — plus ready-to-wear invoices and all payment receipts
- [x] Client can message the tailor assigned to each active/completed order; unread state clears on read; client messages are order-scoped
- [x] Tailor `/messages` desk lists only assigned-bench orders with unread badges and reply composer; "Message client" action on job card
- [x] Seed + idempotent `portal:backfill` provision all existing clients and seed demo conversations; shared demo password for seeded clients
- [ ] Production email/SMS portal-invite delivery and client self-service password reset — demo hand-off/simulated delivery for now

## 6. Measurements

- [x] Separate Shirt/Blazer/Trouser profiles
- [x] Unit, values, fit, notes, date and staff
- [x] Immutable version append and history
- [x] Order pins the exact measurement version and snapshot
- [x] Tailor measurement list and direct measurement IDs scoped to assigned clients
- [x] Tailor client directory exposes client details without unassigned measurement values
- [ ] Client-approved measurement bounds/formats - current 0-500 validation pending sign-off

## 7. Custom tailoring

- [x] Customer, garment, quantity, style/fabric, linked measurement version
- [x] Price, discount, advance, balance
- [x] Booking/delivery dates, instructions, priority
- [x] Unique order number and job card
- [x] Delivery blocked while balance outstanding
- [x] Tailor-scoped job cards/orders and forced own-bench appointments
- [~] Tailor capacity guard — code exists, rejection not exercised in this remediation
- [ ] Ready-made alteration intake with before/after measurements — not implemented

## 8. Production and tailors

- [x] Tailor profiles, skills, capacity and assignment
- [x] Booked → Fabric Issued → Cutting → Stitching → Trial → Alteration → QC → Ready → Delivered/Cancelled
- [x] Stage user/timestamp/notes/rework history
- [x] Tailor can update assigned jobs only; unassigned job/order blocked
- [x] Delivery closes order/job card and post-delivery changes are rejected
- [~] Tailor productivity aggregation — implemented, not reconciled line-by-line

## 9. Fabric and material

- [x] Fabric catalogue, supplier, roll/lot and unit
- [x] Purchased/available/reserved/issued quantities
- [x] Reserve, issue, consumption and wastage
- [x] Return unused **issued** fabric to available stock
- [x] Over-return and over-reconciliation rejected (409)
- [x] Job linkage and roll-balance reconciliation
- [x] Cancellation releases unused reservation
- [~] Fabric balance/wastage reports — implemented, not reconciled line-by-line

## 10. Purchases and suppliers

- [x] Supplier master and GSTIN
- [x] Purchase order, goods receipt and stock update
- [x] Partial receiving
- [x] Supplier payments and outstanding
- [ ] Formal purchase invoice/return document — client template pending

## 11. Finance and expenses

- [x] Customer advances and balance collection
- [x] Customer outstanding is ledger-aware after returns/exchanges
- [x] Supplier outstanding
- [x] Expense categories and shop expenses
- [x] Dedicated `TailorPayout` ledger with matching expense, job-card validation and per-tailor summary
- [x] Daily cash closing
- [x] Income/expense and finance overview; net operating excludes refunds from revenue
- [x] Integer-paise accounting
- [x] Invoice/order/fabric ledger invariants verified after returns, exchanges and payments

## 12. Notifications

- [x] Order/payment/production/trial/ready/reminder event logs
- [x] Consent field and delivery logs
- [x] Simulated provider is disclosed
- [ ] Live WhatsApp/SMS/email provider and approved templates — client/provider input
- [~] Trial/payment reminder automation — event logs exist; scheduler requires provider decision

## 13. Reports and dashboard

- [x] Daily/monthly sales, ready-made vs custom
- [x] Category/size/colour performance
- [x] Stock on hand, low stock, fabric balance/wastage
- [x] Pending/overdue orders and outstanding payments
- [x] Expenses and tailor productivity
- [x] CSV export; actual data, no fabricated totals
- [~] Report totals reconciled by automated ledger invariants, not an accountant line-by-line review

## 14. Users, security and audit

- [x] Six SRS roles and server-side RBAC
- [x] HttpOnly JWT cookies, bcrypt cost 12, SameSite/path/Secure controls
- [x] Single-use refresh rotation with persisted JTI; replay returns 401
- [x] No access token in refresh JSON
- [x] Logout/password change invalidates prior session generation
- [x] Zod validation returns 400 with safe field errors; production 500 has no stack
- [x] Rate limits, Helmet, CORS, HSTS/CSP in production
- [x] Demo-account endpoint removed
- [x] Tailor/accountant measurement scoping
- [x] Read-only client directory for tailor/inventory with server-side financial redaction
- [x] Audit trail for invoice, return, exchange, fabric, payout and permission events; immutable API
- [x] Production dependency audit — `npm audit --omit=dev` reports 0 vulnerabilities (server and client)
- [~] Manager finance view and Accountant `finance.approve` — client decision pending
- [ ] Independent penetration test
- [ ] Email-based reset delivery — provider pending

## 15. Operations and non-functional

- [x] Automated EJSON backup with checksums, indexes, manifest and retention
- [x] Real restore test: 558 documents / 27 collections, indexes recreated, 0 ledger drift
- [x] Health endpoint reports status, database and transaction mode
- [x] Availability sampler with 99.5% target
- [x] Authenticated performance benchmark against the under-2-second target
- [x] Production fails fast on standalone MongoDB or missing/dev JWT secrets
- [~] External uptime monitor/alert destination — hosting choice pending
- [~] 30-day production availability evidence — local sample only
- [ ] Agreed RPO/RTO, off-site encrypted retention — client decision
- [ ] Container/CI/hosting manifest — deployment task

## 16. UI, platforms and quality

- [x] Entry starts at `/login`; public landing removed; unknown routes return to login
- [x] Bright editorial login with email/password, forgot password, loading/error states and role redirects
- [x] No cut-off or horizontal overflow at 1920/1440/1366/390 widths
- [x] Responsive layout, mobile navigation, loading/error/empty states
- [x] Warm ivory/cream/espresso/champagne/sage visual system with local photography
- [x] PWA manifest/service worker built
- [~] Offline install/use not exercised
- [~] One flaky tailor mobile-navigation browser case passed in isolation
- [x] English UI, keyboard/focus considerations and reduced motion

## 17. Test evidence

| Suite | Result |
|---|---|
| Unit tests | 18/18 |
| API smoke | 29/29 |
| RBAC/security harness | 259/259 |
| Client portal browser verification | Pass; client + tailor desktop/mobile, invite flow, message send/reply |
| Workflow harness | 48/48 |
| Financial regression | 28/28 |
| Operations regression | 27/27 |
| Concurrency/atomicity probe | 7/7 |
| Client production build | Pass |
| Playwright auth/UI workflows | Pass |
| Full browser route suite | 11/12; isolated rerun 1/1 |
| Backup/restore | Pass; 0 ledger drift |
| Production-mode probe | Pass; demo 404, no stack, replica set |

## 18. Client clarifications still open

- CA-confirmed GSTIN, PAN, address, GST rates, invoice terms and financial-year settings.
- RPO/RTO, retention, off-site storage and maintenance windows.
- Manager finance view, Accountant `finance.approve`, discount ceilings and approval policy.
- Notification provider, sender identities, template approvals and reminder schedule.
- Branded PDF template/sign-off; printer/scanner/hardware validation.
- Measurement bounds/formats and legacy opening-data migration.
- Purchase invoice/return, ready-made alterations, physical counts, stock transfers and multi-branch scope.
- UAT sign-off, user guide/training, REST API reference and independent security testing.

## 19. Known boundaries

- Demo data is deterministic; integration/UI writes mutate it, so re-seed after test runs.
- Notifications are simulated until provider credentials are supplied.
- Client portal is invite-only (no public registration); demo credentials are shown once to staff and invites are logged as simulated; client password reset is not wired yet.
- Refunds are recorded against a chosen method; no payment-gateway refund call.
- Multi-branch transfers, native apps, e-invoice/e-way bill and accounting integrations are outside the current single-branch scope.
- Backups/hosting/TLS/RPO/RTO remain deployment responsibilities.
- Availability and performance evidence is local production-mode, not a multi-node production SLA.

## 20. Remediation summary

The original critical defects - return/refund over-payment, unpaid refunds, phantom balances, B2C inter-state GST, standalone-only atomicity, refresh replay, validation 500s, tailor measurement leaks, accountant measurement exposure and demo credential disclosure - are fixed and covered by regression tests. Issued-fabric returns, exchanges and the tailor payout ledger are implemented. Client records are now visible read-only across all six roles, with financial and unassigned-measurement detail redacted server-side; partial client edits no longer blank omitted fields. A client-facing portal (order tracking, full order/payment detail, automatic portal login for new clients, and order-scoped client ↔ assigned-tailor messaging plus a tailor message desk) was added on 18 December 2026. Backups, restore, health monitoring and measurement scripts are in place. Production go-live still requires the client decisions and external integrations above.
