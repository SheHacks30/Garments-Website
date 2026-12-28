# Automora Atelier ERP — Business Workflow Specification

> Source: `Garment_ERP_Requirements_SRS_Automora.pdf` (SRS v1.0, 12 Dec 2026)
> Scope: single branch, English, responsive web + PWA, configurable GST.
> This document is the implementation contract. Any statutory tax or invoice-format value remains subject to Chartered Accountant sign-off.

## 1. Operating model

The house runs two connected revenue engines over one stock and customer ledger:

1. **Ready-made retail** — variant-level stock, POS, GST invoice, split payment, returns.
2. **Made-to-measure tailoring** — measurement version, fabric reservation, job card, production stages, trial/alteration, balance collection, delivery.

All financially posted records are reversible but never hard-deleted.

## 2. Core workflow

```mermaid
flowchart LR
    A[Customer arrives] --> B{Purchase intent}
    B -->|Ready-made| C[POS / variant selection]
    C --> D[Stock check]
    D --> E[Discount + GST calculation]
    E --> F[Split payment]
    F --> G[Post invoice + ledger]
    G --> H[Deduct exact variant stock]
    H --> I[Customer history]

    B -->|Bespoke| J[Select garment / fabric]
    J --> K[Select or capture measurement version]
    K --> L[Quote + delivery date + advance]
    L --> M[Reserve fabric + create job card]
    M --> N[Tailor assignment]
    N --> O[Cutting → Stitching → Trial]
    O --> P{Alteration?}
    P -->|Yes| Q[Alteration + rework trail]
    Q --> O
    P -->|No| R[Quality check]
    R --> S[Collect balance]
    S --> T[Delivery + immutable order history]

    U[Supplier] --> V[Purchase order]
    V --> W[Goods receipt / fabric roll]
    W --> D
    W --> J
```

## 3. Workflow definitions

Status legend for this build: **Implemented**, **Demo integration**, **Pending clarification**. Implementation detail is tracked in `CHECKLIST.md`.

### WF-01 Admin onboarding and company configuration

- **Start:** Owner signs in for the first time.
- **Action:** Verify house profile, legal name, GSTIN, registered address, state code, financial year, invoice series, tax defaults, payment modes, discount ceilings.
- **Required data:** Legal name, GSTIN, address, state code, invoice prefix, financial year, GST rates, price tax treatment (inclusive/exclusive), discount ceilings.
- **Validation:** Unique GSTIN format, valid 2-digit state code, permitted tax rates, non-overlapping financial year, positive invoice sequence.
- **Next:** Configuration is versioned in company settings; newly posted documents snapshot tax + company details. Invoice numbers are issued from an atomic counter.
- **Database:** `settings` upsert, `auditlogs` entry, `counters` for invoice/order sequences.
- **Failure:** Invalid or incomplete tax identity blocks configuration save.
- **Access:** Owner only.
- **Flag:** Actual GSTIN, CA-approved HSN codes/rates, invoice footer and statutory wording are client-supplied before production.

### WF-02 Authentication and RBAC

- **Start:** Staff member opens the app.
- **Action:** Sign in with email/password. JWT access + refresh tokens are set as HttpOnly, SameSite cookies.
- **Validation:** Active user, hashed password, rate-limited attempts, role present.
- **Next:** UI loads only routes permitted by role. API enforces the same permissions server-side.
- **Database:** `users.lastLoginAt`, `auditlogs` for login, role change and security-sensitive actions.
- **Failure:** Generic invalid-credentials response; disabled accounts denied; expired access token transparently refreshed once.
- **Access:** All staff; password resets require a configured email provider.
- **Flag:** Real password-reset delivery and provider selection need production credentials. Local build exposes the reset request only.

### WF-03 Product and variant management

- **Start:** Inventory Manager or Manager opens catalogue.
- **Action:** Create/edit/deactivate a product; add size/colour variants, SKU, barcode, HSN, GST rate, purchase price, selling price, reorder level.
- **Validation:** Unique SKU/barcode, positive prices, non-negative stock, valid GST rate, no deletion once transacted.
- **Next:** Variant appears in POS/stock. Reorder thresholds recalculate low-stock status.
- **Database:** `products` (embed tightly-coupled variants), `auditlogs`.
- **Failure:** Duplicate SKU/barcode returns field-level conflict. Posted products are deactivated, never deleted.
- **Access:** Owner, Manager, Inventory; read for Sales, Accountant.

### WF-04 Ready-made sale and GST invoice

- **Start:** Sales selects customer (or Walk-in) in POS.
- **Action:** Search/scan product, choose exact size/colour, add quantity, apply authorised discount, select split payments, post invoice.
- **Validation:** Stock ≥ requested for each variant; discount ≤ role ceiling; payments > 0 and ≤ total; HSN/GST configured; idempotency key prevents duplicate posting.
- **Next:** Server calculates line-level tax snapshots, creates invoice and payments, decrements only sold variants, records stock ledger, updates customer history. Invoice preview/PDF becomes available.
- **Database:** `invoices`, `payments`, `products.variants.stock`, `inventorymovements`, `auditlogs`; atomic counter.
- **Failure:** Any stock race rolls back all posted lines and payments. Invalid discount is rejected before posting with the allowed ceiling.
- **Access:** Owner, Manager, Sales. Accountant can view; Tailor denied.

```mermaid
sequenceDiagram
    actor S as Sales
    participant UI as POS
    participant API as Invoice service
    participant DB as MongoDB
    S->>UI: Select variant + payment
    UI->>API: POST /invoices (Idempotency-Key)
    API->>DB: Validate stock and discount
    API->>DB: Create invoice snapshot
    API->>DB: Atomic decrement variant stock
    API->>DB: Write inventory + payment ledgers
    DB-->>API: Committed
    API-->>UI: Invoice + balance
    UI-->>S: Print / PDF
```

### WF-05 Return, exchange and credit note

- **Start:** Manager locates posted invoice.
- **Action:** Select returned quantities, condition, disposal/restock decision, refund mode.
- **Validation:** Cannot exceed sold minus already returned quantity; original invoice only; management approval permission.
- **Next:** Credit note and refund record created. Restock writes inventory ledger. Original invoice stays immutable with return references.
- **Database:** `salesreturns` (credit note), `payments` (negative refund), `inventorymovements`, `invoices.returnReferences`, `auditlogs`.
- **Failure:** Invalid quantities or unauthorised user rejected. No hard delete.
- **Access:** Owner, Manager. Sales can view the flow and hand it to a manager.
- **Flag:** Refund to source (card/UPI) requires payment provider integration; this build records the refund and prints the credit note.

### WF-06 Inventory control

- **Start:** Receipt, count, damage, or discrepancy.
- **Action:** Request adjustment; approve; receive stock. Negative stock is blocked by default.
- **Validation:** Reason required; quantity non-zero; stock cannot go negative unless the setting is explicitly enabled and the actor has approval.
- **Next:** On approval, variant stock and a signed movement ledger entry are written.
- **Database:** `inventoryadjustments`, `inventorymovements`, `products.variants.stock`, `auditlogs`.
- **Failure:** Inventory Manager requests remain pending until Owner/Manager approval.
- **Access:** Inventory Manager can request and receive; Owner/Manager approve adjustments; Tailor denied.

### WF-07 Customer CRM

- **Start:** Customer lookup by name or mobile.
- **Action:** Create customer, edit permitted fields, record notes/preferences/consent.
- **Validation:** Unique mobile and customer code; valid email; explicit marketing consent.
- **Next:** Customer 360 displays purchases, bespoke orders, payments, measurements, appointments.
- **Database:** `customers`, optional quick-add from POS/tailoring, `auditlogs`.
- **Failure:** Duplicate mobile returns existing customer suggestion; no silent merge.
- **Access:** Owner, Manager, Sales, Accountant (read mostly), Tailor only order-linked measurement data.

### WF-08 Customer measurements and versions

- **Start:** Customer measurement capture or update.
- **Action:** Choose garment profile (Shirt, Blazer, Trouser), enter values/unit/fit/staff/notes.
- **Validation:** Profile type required; numeric values within human-plausible bounds; unit required.
- **Next:** A **new immutable version** is appended. Existing versions are never edited. Tailoring order pins the selected version + snapshot.
- **Database:** `measurementprofiles.versions` push, `auditlogs` with before/after metadata.
- **Failure:** No destructive update endpoint exists.
- **Access:** Owner, Manager, Sales; Tailor can view only measurements for assigned jobs.

### WF-09 Custom tailoring order booking

- **Start:** Customer opts for bespoke shirt/blazer/trouser.
- **Action:** Select garment/style, fabric and metres, existing or new measurement version, price/discount, advance, delivery date, tailor, instructions.
- **Validation:** Customer + measurement version, positive total, discount ceiling, 0 ≤ advance ≤ total, future delivery date, sufficient unreserved fabric.
- **Next:** Unique order + job card created; fabric reserved; advance payment recorded; confirmation notification log; order appears on production board.
- **Database:** `tailoringorders`, `jobcards`, `fabricmovements`, `fabricrolls`, `payments`, `notifications`, `auditlogs`.
- **Failure:** Invalid measurement reference, insufficient fabric, or discount over ceiling prevents all writes.
- **Access:** Owner, Manager, Sales. Production sees assigned cards.

```mermaid
stateDiagram-v2
    [*] --> Booked
    Booked --> FabricIssued
    FabricIssued --> Cutting
    Cutting --> Stitching
    Stitching --> Trial
    Trial --> Alteration: fit changes
    Alteration --> Trial: refit
    Trial --> QualityCheck: approved
    Stitching --> QualityCheck: no trial required
    QualityCheck --> Ready
    Ready --> Delivered: balance cleared
    Booked --> Cancelled
    Delivered --> [*]
```

### WF-10 Job card and tailor assignment

- **Start:** New tailoring order is posted.
- **Action:** Manager assigns tailor with the right skill; tailor updates assigned stages.
- **Validation:** Tailor active and skilled for garment; stage transitions forward; delivering requires zero balance.
- **Next:** Each update writes stage, user, timestamp, note and rework flag to the job-card history and order status.
- **Database:** `jobcards`, `tailoringorders.status`, `notifications`, `auditlogs`.
- **Failure:** Tailor cannot see or update unassigned work. Backward movement requires a reason and is recorded as rework.
- **Access:** Owner, Manager assign/update; Tailor updates own assigned cards only.

### WF-11 Fabric purchase, roll registration and movement

- **Start:** Fabric delivery.
- **Action:** Register/choose fabric, roll/lot, purchased metres, cost, supplier. Reserve for a job, issue, record consumption/wastage/return.
- **Validation:** Quantity > 0, roll balance cannot go negative, reservations cannot exceed available, movement must reference roll and reason.
- **Next:** Available, reserved, consumed and wastage values reconcile. Fabric movements link to the tailoring order.
- **Database:** `fabrics`, `fabricrolls`, `fabricmovements`, `auditlogs`.
- **Failure:** Insufficient fabric rejects reservation/issue. Movements are append-only.
- **Access:** Owner, Manager, Inventory. Sales reads availability; Tailor records consumption only for assigned issues.

### WF-12 Trial and alteration

- **Start:** Garment reaches trial or a ready-made alteration is requested.
- **Action:** Book appointment, record fitting notes, before/after measurements, due date, tailor and charge.
- **Validation:** Customer required; linked sale/order where applicable; due date.
- **Next:** Appointment enters calendar; alteration creates a rework stage; completion requires fitting confirmation.
- **Database:** `appointments`, `jobcards.stages.rework`, optional `tailoringorders`, `notifications`.
- **Failure:** Duplicate/overlapping trial slots are flagged.
- **Access:** Owner, Manager, Sales book; Tailor records fitting notes for assigned work.

### WF-13 Supplier and purchase management

- **Start:** Reorder trigger or ad-hoc purchasing.
- **Action:** Create PO, receive goods, update stock/fabric roll, record supplier invoice/payment.
- **Validation:** Supplier GSTIN format; item quantities positive; cannot receive above ordered without explicit tolerance; outstanding reconciles.
- **Next:** PO status moves ordered → partial → received. Receipt changes stock/rolls; supplier payable updates.
- **Database:** `suppliers`, `purchaseorders`, optional receipts bound to PO, `inventorymovements`, `fabricrolls`, `payments`.
- **Failure:** Duplicate receipt is blocked. Cancelled POs do not change stock.
- **Access:** Owner, Manager, Inventory; Accountant views payables and records payouts.

### WF-14 Finance, payments and expenses

- **Start:** Customer advance/balance or shop expense occurs.
- **Action:** Record customer receipt, supplier payout, tailor payout, expense. Close the day's cash.
- **Validation:** Amount > 0; tender mode valid; invoice/order balance not exceeded (unless prepayment handled as customer advance); expense category required.
- **Next:** Ledgers update instantly; outstanding is derived from invoice and tailoring balances; audit trail retained.
- **Database:** `payments`, `expenses`, `dailyclosings`, `invoices`, `tailoringorders`, `auditlogs`.
- **Failure:** Duplicate idempotency key rejected. Posted financial entries cannot be deleted.
- **Access:** Owner, Accountant, Manager (operations); Sales may collect only against created documents.
- **Flag:** Payment gateway, e-invoice and e-way bill are out of SRS scope. Cash-drawer integration is not included.

### WF-15 Notifications

- **Start:** Order confirmation, payment, stage change, trial reminder, ready-for-delivery, payment reminder.
- **Action:** Queue approved template to consented channel.
- **Validation:** Customer consent and configured channel/provider; template required.
- **Next:** Delivery log records provider, status and timestamps. Failures are retryable.
- **Database:** `notifications`; settings provider configuration.
- **Failure:** No provider credentials → log is flagged simulated, never presented as truly delivered.
- **Access:** Owner, Manager, Sales for customer messages; Accountant for payment reminders.
- **Flag:** WhatsApp Business / SMS / email credentials, templates and consent wording are production dependencies.

### WF-16 Reports and analytics

- **Start:** Owner/Manager/Accountant selects range.
- **Action:** Review actual sales, category/variant, stock, fabric, production, outstanding, expenses, tailor productivity.
- **Validation:** Date range valid; role-scoped data.
- **Next:** CSV export; no precomputed fake dashboard numbers.
- **Database:** Read-only aggregations from the operational collections.
- **Failure:** Empty data returns a deliberate empty state, not synthetic values.
- **Access:** Owner, Manager, Accountant; Inventory sees inventory-only report sections.
- **Flag:** Final statutory report layouts and CA reconciliation formats await sign-off.

### WF-17 Audit and security

- **Start:** Any sensitive action.
- **Action:** Append actor, action, entity, timestamp, before/after values, request metadata.
- **Validation:** Append-only; access restricted.
- **Next:** Owner can investigate invoices, discounts, refunds, stock, measurements, permissions.
- **Database:** `auditlogs`, immutable records.
- **Failure:** Audit failure on sensitive mutations aborts or is surfaced for review.
- **Access:** Owner only.

## 4. Module dependency map

```mermaid
flowchart TD
    SET[Company settings / tax] --> AUTH[Users / roles / audit]
    AUTH --> POS[POS + GST invoice]
    AUTH --> TAIL[Tailoring orders]
    MASTER[Product / customer / supplier master] --> POS
    MASTER --> TAIL
    MASTER --> STOCK[Inventory]
    STOCK --> POS
    STOCK --> PURCHASE[Purchase / receiving]
    CRM[Customer CRM] --> POS
    CRM --> MEAS[Measurement versions]
    MEAS --> TAIL
    FABRIC[Fabric + rolls] --> TAIL
    TAIL --> JOB[Job cards / production]
    JOB --> TRIAL[Trial / alteration]
    TAIL --> NOTIFY[Notifications]
    POS --> NOTIFY
    POS --> FIN[Finance / payments / expenses]
    TAIL --> FIN
    PURCHASE --> FIN
    FIN --> REPORTS[Reports / dashboard]
    JOB --> REPORTS
    STOCK --> REPORTS
    FABRIC --> REPORTS
```

## 5. Cross-module integrity rules

- Retail posting decrements exactly one selected variant, never the product total.
- Tailoring booking references an exact measurement profile version and stores a measurement snapshot at booking time.
- A measurement update appends a version; it never mutates a version referenced by an order.
- Fabric reservation increases `reservedQty` and decreases unreserved stock; issue consumes reservation; consumption/wastage are append-only.
- Every customer payment updates the linked document balance and creates a payment ledger entry.
- Delivery is blocked while a tailoring balance remains.
- Invoice and credit-note pricing, tax rates, descriptions and company tax identity are snapshotted.
- Financial documents are reversed, not deleted.
- Every sensitive mutation is audited.

## 6. Open clarifications (must be resolved before production)

1. **GST configuration:** legal GSTIN, HSN mappings, rates, inclusive/exclusive pricing, rounding and invoice statutory fields must be supplied/approved by the client's CA. Build uses configurable seeded demo values.
2. **Notification providers:** WhatsApp Business/SMS/email provider credentials, approved templates and consent language. Build logs simulated delivery until configured.
3. **PDF branding:** final logo, invoice footer, terms, authorised signatory and receipt format.
4. **Measurement formats:** final human validation bounds and measurement labels per garment/fit.
5. **Barcode/printing hardware:** scanner and thermal/A4 printer models for on-site validation.
6. **Opening stock and migration:** final catalogue, opening stock valuation and migration cut-off.
7. **Refund settlement:** whether refunds are cash/credit-note only or gateway-initiated.
8. **Multi-branch readiness:** branch field exists in settings/users but no branching UI in this release.
9. **Password reset delivery:** SMTP/provider integration is not in the current environment.
10. **Backup RPO/RTO and hosting:** final managed MongoDB/environment targets.

### Assumptions adopted for the working build

- Selling prices are tax-inclusive by default, configurable in settings.
- Same-state supply defaults to CGST/SGST; the transaction stores an explicit tax snapshot.
- Discount ceilings: Owner 100%, Manager 25%, Sales 5%; configurable.
- Single legal entity; customer GSTIN drives inter-state IGST only when present and different from the seller state.
- Inventory adjustments require Owner/Manager approval except for owners and managers themselves acting directly.
- Balance payment is mandatory before bespoke delivery.
- Notifications are simulated unless provider credentials are configured.
- Payment gateway, e-invoice/e-way bill, native apps and advanced accounting are explicitly excluded by SRS.
