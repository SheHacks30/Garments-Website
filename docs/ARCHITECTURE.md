# Architecture & Data Plan

## Stack

- **Client:** React 19, Vite, React Router, TanStack Query, Motion, Recharts, Three.js/React Three Fiber (lazy cloth-drape study), PWA manifest/service worker. Local licensed menswear photography, editorial light theme, and browser print-to-PDF for documents.
- **API:** Node.js, Express, layered routes/controllers/services, Zod validation, centralized errors, JWT cookies, RBAC middleware, rate limiting, Helmet, compression, append-only audit logger.
- **Data:** MongoDB + Mongoose 9, references for business entities, embedded tightly coupled variants/versions/lines, unique indexes, integer paise.
- **Deployment:** Single origin in production (Express serves built PWA); dev Vite proxy. Environment-driven secrets.

## Folder structure

```
/
  docs/                     workflow, role matrix, architecture, checklist
  server/
    src/
      config/               env, db connection
      middleware/           auth, rbac, validation, errors, audit
      models/               Mongoose domain models
      services/             pricing, stock, numbering, notifications
      controllers/          API handlers
      routes/               versionless /api route groups
      seed/                 deterministic demo data
      utils/                money, dates, async, ids
      app.js                Express wiring
      index.js              bootstrap
  client/
    public/                 manifest, icons, local photography
    src/
      components/           AppShell, editorial banner, invoice, modals, UI primitives
      context/              auth, toast
      lib/                  API client, formatting, nav, imagery register
      pages/                all product screens and detail routes
      styles/               light design system and legacy structural rules
    e2e/                    Playwright smoke/flow/write suites
```

## Collections and relationships

| Collection | Purpose | Key references / indexes |
|---|---|---|
| `users` | Staff accounts, active state, password hash, role key | unique email; role |
| `roles` | Permission arrays per role | unique key |
| `clientaccounts` | Client-portal logins, separate from staff users | customer unique; email unique; refresh JTI / token version |
| `messages` | Client ↔ assigned-tailor order messages and read state | customer; order; tailor; readByClient / readByTailor |
| `settings` | Singleton house identity, tax, invoice, discounts, providers | singleton key |
| `counters` | Atomic sequence generation | unique key |
| `products` | Product shell with embedded variants | unique product code; variants.sku/barcode unique sparse |
| `inventorymovements` | Append-only signed stock ledger | product, variant, reference |
| `inventoryadjustments` | Request/approval workflow | adjustmentNumber unique; status |
| `customers` | CRM master | customer code unique; mobile unique |
| `measurementprofiles` | Per customer + garment, append-only versions | customer + garment unique; order pins version |
| `invoices` | GST snapshot, lines, balances, returns | invoiceNumber unique; idempotencyKey sparse unique |
| `salesreturns` | Credit note, disposition and exchange link | creditNoteNumber unique; original invoice; optional exchange invoice |
| `tailorpayouts` | Dedicated per-tailor payout ledger | payoutNumber unique; tailor; matching expense |
| `payments` | Customer, supplier, tailor, refund ledger | references; method; date |
| `tailoringorders` | Bespoke contract and delivery state | orderNumber unique; customer; measurement snapshot; fabric |
| `jobcards` | Production assignment and stage history | jobNumber unique; order; tailor |
| `tailors` | Skills, capacity, contact | unique code |
| `fabrics` | Fabric catalogue | fabric code unique |
| `fabricrolls` | Roll/lot stock and valuation | rollNumber unique; fabric |
| `fabricmovements` | Reserve/issue/consume/waste/return ledger | roll; tailoring order |
| `suppliers` | Supplier master | supplier code; GSTIN |
| `purchaseorders` | Purchase order + receiving | poNumber unique; supplier |
| `expenses` | Operating expenses and payouts | category/date index |
| `appointments` | Trials and fittings | date/time; customer |
| `notifications` | Outbound delivery and consent log | channel/status/date |
| `auditlogs` | Sensitive action history | actor/date/entity |
| `dailyclosings` | Daily cash reconciliation | unique closing date |

## Financial conventions

- Every API monetary field is an integer number of **paise**.
- Inputs are converted at API boundaries; UI formats `₹` from paise.
- Tax and totals are aggregated with integer math and explicit rounding at the invoice level; snapshots are stored on the transaction.
- GST calculation supports tax-inclusive/exclusive prices and intra-state (CGST + SGST) vs inter-state (IGST) using stored seller/customer state codes.
- Seed values are clearly demo data and not presented as statutory truth.

## Key guards

- No negative stock by default; atomic decrement conditioned on stock.
- Invoice, return, exchange and collection multi-write paths run in `withTransaction`; production refuses standalone MongoDB.
- Returns cap cash refunds at net cash retained; exchanges transfer paid cash before refunding any excess.
- Refresh tokens rotate atomically through a persisted per-user JTI and are single-use.
- Tailor measurement/appointment access is scoped to assigned clients; accountant measurement access is permission-gated.
- Tailor and Inventory hold read-only `customers.view`; customer financial stats, invoices and payments are omitted unless the role has `sales.view` or `finance.view`.
- Client PATCH uses a no-defaults update schema so partial edits cannot blank omitted fields.
- Client portal sessions use a distinct JWT `kind: 'client'` and `ClientAccount` collection. Staff middleware rejects client tokens; `authenticateClient` rejects staff tokens. `/auth/me`, `/auth/refresh` and `/auth/logout` handle both account types with the same single-use refresh rotation and cookie flags.
- Portal endpoints derive scope only from `req.customer` (the account's linked customer) and never accept a customer id from the request. Messaging validates order ownership for clients and `assertOrderAssignedToTailor` for tailors.
- New clients automatically receive a `ClientAccount` (bcrypt hash only); the plaintext demo password is returned once in the create response, never logged or stored in audit/notification records.
- Unique idempotency key on invoices.
- Measurement history append-only; no update endpoint.
- Invoices/credit notes use atomic counters.
- Server calculates every total; client totals are previews only.
- Tailor route filters to assigned jobs. Finance data blocked at middleware. Unassigned client detail exposes the client profile but not measurement values or commission money.
- Production delivery blocked until tailoring balance is zero.
- Every sensitive mutation produces an audit event.

## Client portal & messaging

- **Accounts:** `ClientAccount` (customer ref, unique login email, password hash, active, lastLoginAt, tokenVersion, refreshJti) is separate from `User`, so staff role counts, admin staffing UI and role permissions remain unchanged. Portal accounts carry only the fixed scope `portal.view`.
- **Provisioning:** `services/client-portal.service.js` creates the login when a client is created (and syncs the login when staff change the client's email). Login uses the customer's email when available and not taken by a staff/admin account; otherwise a synthetic `<mobile>@client.automora.house` address is used. Demo password rule is `Client@` + last four mobile digits; seeded clients share the seed demo password. `server/scripts/backfill-portal.mjs` (npm `portal:backfill`) provisions existing clients idempotently and seeds demo conversations.
- **Portal API (`/api/portal`, `authenticateClient`):**
  - `GET /overview` returns only the signed-in customer's own profile, bespoke orders (style, cloth, measurement snapshot, job-card stage history, tailor, price/paid/balance, per-order receipts), ready-to-wear invoices, payment receipts, appointments and summary totals. Financial/internal fields such as staff notes, customer snapshots, createdBy and role data are omitted.
  - `GET /messages` returns the customer's messages with order/tailor context; `POST /messages` accepts only an order owned by the customer that has an active/completed job card with an assigned tailor; `POST /messages/read` clears client-side unread state.
- **Tailor desk (`/api/messages`, `authenticate` + `requireRole('tailor')`):**
  - `GET /threads` lists assigned orders from `assignedOrderIds(tailor)` with their messages and unread counts; `POST /messages` checks `assertOrderAssignedToTailor`; `POST /messages/read` clears tailor-side unread state.
- **UI:** `PortalShell` + `/portal` (overview), `/portal/orders` (full order/invoice/receipt archive), `/portal/messages` (conversation + composer). Staff `/messages` is the tailor message desk, reachable from the tailor nav with unread badge and from the job card "Message client" action. The shared `/login` routes clients to `/portal` via `homeFor(permissions)`; staff routes remain permission/role guarded. Creation in the client book shows a one-time credential panel for the new portal login.
- **Demo delivery:** the invite notification is written as `simulated` through the existing notification log (no password in the message); real email/SMS delivery and client password reset remain provider-dependent.

## UI design system

**Concept:** a private tailoring house ledger. Editorial serif display type, deep near-black surfaces, ivory, champagne and muted gold; thin rules and generous negative space instead of dashboard card walls.

- **Palette:** ink `#0B0D0C`, surface `#121512`, raised `#181C18`, line `rgba(214,194,160,.16)`, ivory `#F1EADD`, muted `#9A9D93`, champagne `#D8BE91`, gold `#C6A56F`, wine accent `#7A2D32`.
- **Type:** Cormorant Garamond (display), Manrope (interface/data), tabular numerals for money.
- **Surfaces:** matte panels, selective glass header, 1px warm borders, deep soft shadows. No grain overlay, no blue Bootstrap look, no rainbow gradients.
- **Layout:** 244px atelier rail on desktop; contextual topbar; asymmetric editorial sections; bottom navigation + PWA on small screens.
- **Motion:** motion page transitions, staged reveals, animated figures and charts, draggable production board, drawers/modals. Reduced-motion respected. 3D only where useful; static illustrated fallback for mobile and reduced capability.
- **3D:** procedural shirt/blazer atelier preview in dashboard, login and product quick-view. Rotatable, auto-stops on interaction, DPR-capped; not used in dense operational tables.
- **Charts:** hand-styled Recharts with warm tonal scales, no generic bright blues.

## Screen plan

- `/login` — shared staff/client sign in, forgot-password request; routes to the role workspace or client portal.
- `/portal`, `/portal/orders`, `/portal/messages` — client atelier: order tracking, full order/invoice/receipt archive, assigned-tailor messaging.
- `/messages` — tailor-only client message desk for assigned orders.
- `/` — management dashboard, live KPIs, sales curve, production constellation, stock alerts, recent transactions.
- `/products`, `/products/:id` — editorial catalogue + product detail, 3D quick view, variants, SKU/barcode, editing.
- `/inventory` — stock overview, movement ledger, adjustments + approvals, low stock.
- `/pos` — full POS with variant selection, customer, authorised discount, GST, split payment, invoice preview/PDF.
- `/sales` — invoices, return/credit-note workflow, payment status.
- `/customers`, `/customers/:id` — directory and Customer 360, measurement versions, purchase/payment/order histories.
- `/tailoring` — bespoke order register and multi-step booking wizard; job card.
- `/production` — board, tailor assignment, stage moves, trials, rework trail.
- `/fabrics` — fabric library, rolls, reserve/issue/consume/waste.
- `/procurement` — suppliers and purchase orders/receiving.
- `/finance` - cash control, expenses, customer/supplier outstanding, tailor payout ledger, daily close.
- `/reports` — range filters, sales/inventory/production/fabric/finance analytics and exports.
- `/notifications` — templates, send, consent and delivery logs.
- `/appointments` — trial/fitting calendar.
- `/users` — staff accounts and editable role matrix.
- `/audit` — filterable sensitive activity log.
- `/settings` — house identity, tax/GST, billing and provider configuration.
- `/not-found` — branded 404.

## Delivery approach

1. Contract + workflow docs.
2. Backend foundation: auth, RBAC, models, pricing/stock/numbering services.
3. Seed deterministic realistic data.
4. API routes across sales, tailoring, inventory, fabric, procurement, finance, reports.
5. Client shell and design system.
6. Operational screens and connected flows.
7. 3D/animation layer + PWA.
8. Build, smoke test APIs, responsive validation, polish.
