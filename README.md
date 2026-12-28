# Automora Atelier — House ERP

A single-branch garment ERP for **Automora Tech Solutions LLP**: ready-made shirt and blazer retail, bespoke commissions, atelier production, cloth, purchasing, client books and the house ledger. The interface is a warm editorial menswear system — ivory paper, espresso type, champagne accents and locally stored fashion photography — with a complete mobile PWA shell.

## Design direction

The application now uses a light, warm house palette (`#F7F4ED` ivory, `#302820` espresso, `#B89A68` champagne) and real menswear photography rather than procedural garment illustrations. Product photography, fabric close-ups and atelier editorial imagery are stored locally under `client/public/images`; the source register is in `docs/PHOTOGRAPHY.md`.


## What is implemented

- **Counter & GST billing** — product search/barcode, variant selection, split payments, server-authoritative quotes, inclusive/exclusive GST, intra/inter-state tax snapshots, invoice idempotency, returns with capped refunds and credit notes, exchanges with replacement invoices, printable invoice documents.
- **Client book & measurements** — client 360, consent, preferences, immutable Shirt/Blazer/Trouser measurement versions, fitting diary, role-scoped measurement access.
- **Client portal & messaging** — every new client gets a private portal login automatically; clients sign in on `/login` and land in `/portal` to follow commission stages, style, cloth, measurements, prices, payments, invoices, fittings and their assigned tailor. Clients can message their assigned tailor on each commission; tailors answer from the `/messages` desk (assigned benches only, unread counts). New-client credentials are shown once to staff in demo mode and the invite is logged as simulated delivery.
- **Bespoke atelier** — commission intake, measurement version pinning, cloth reservation, stage-tracked job cards, tailor skills/capacity assignment, trial/alteration notes, balance-guarded delivery, issued-fabric returns.
- **Cloth & stock** — fabric catalogue, real textile photography, rolls/lots, reserve/issue/consume/waste/return, per-variant stock movements, approval-controlled adjustments, purchase orders with partial receiving, and an optional Three.js cloth-drape study.
- **Finance** — receipts and refunds, expenses, supplier payables/payments, customer receivables, dedicated per-tailor payout ledger, daily drawer closing, date-ranged overview.
- **Reports** — live sales, category/variant performance, monthly rhythm, payment mix, stock, cloth, production, tailor productivity, receivables and expenses.
- **House control** — staff accounts, role permissions, discount ceilings, tax/company/bank settings, append-only audit trail, global search.
- **Platform** — JWT HttpOnly cookies with single-use refresh rotation, bcrypt, Helmet, rate limits, RBAC on every route, responsive layouts, reduced-motion support, PWA manifest/service worker, Express-served production build, automated backup/restore and health monitoring.

Every figure on the dashboard and reports is calculated from seeded or live records; no metric is hardcoded.

## Stack

- **Client:** React 19, Vite, React Router, TanStack Query, Motion, Recharts, Three.js / React Three Fiber (lazy fabric study), Lucide, PWA.
- **API:** Node.js, Express, Mongoose, Zod, JWT, Helmet, rate limiting, append-only audit.
- **Data:** MongoDB, integer paise for all money, embedded variants/measurement versions/document lines.

## Run locally

Requirements: Node.js 20+, MongoDB running on `127.0.0.1:27017` (or set `MONGODB_URI`).

```powershell
npm install
npm --prefix server install
npm --prefix client install
npm run seed
npm run dev
```

- Client: http://localhost:5173 (opens at `/login`)
- API: http://localhost:5000

Configuration lives in `server/.env`; `server/.env.example` documents the keys. The development secrets in `.env` are intentionally local-only and must be replaced in production.

### Production-style run

MongoDB must be a replica set in production; the API refuses to start against a standalone server.

```powershell
npm run build
npm start
```

Express serves the built PWA at http://localhost:5000 with SPA fallback and no-cache headers for the shell, service worker and manifest. Use HTTPS, secure production secrets and a managed MongoDB replica set when deploying.

## Demo accounts

All seeded accounts use the password **`Automora@2026`**.

| Account | Role |
|---|---|
| `owner@automora.house` | Owner — full control, audit, settings |
| `manager@automora.house` | Manager — operations, approvals, atelier |
| `sales@automora.house` | Sales — POS, clients, bespoke intake |
| `inventory@automora.house` | Inventory — catalogue, stock, cloth, purchasing |
| `tailor@automora.house` | Tailor — assigned job cards and fittings |
| `accounts@automora.house` | Accountant — ledgers, payments, expenses, reports |
| `ayaan.mehta@example.com` | Client portal — active blazer commission, tailor conversation (same demo password) |

These are deterministic local seed accounts. Every seeded client email has a portal account with the same demo password. A client created in the app gets an automatic portal login; the demo password is `Client@` plus the last four digits of their mobile and is shown once to the creating staff member. The previous development-only demo-account API has been removed; the app opens at `/login`. Existing databases can be backfilled with `npm --prefix server run portal:backfill` (idempotent).

## Verification

Current suites (18 December 2026):

```powershell
npm --prefix server run test:unit          # 18/18
node server/scripts/smoke.mjs             # 29/29
node server/scripts/audit-rbac.mjs        # 259/259 (includes client portal isolation checks)
node server/scripts/audit-workflows.mjs   # 48/48 (writes; re-seed)
node server/scripts/regression-finance.mjs    # 28/28 (writes; re-seed)
node server/scripts/regression-operations.mjs # 27/27 (writes; re-seed)
npm --prefix server run backup
npm --prefix server run restore:test
npm --prefix server run monitor:availability
npm --prefix server run test:performance
```

Browser suites in `client/e2e`:

```powershell
npm --prefix client exec playwright test
```

The Playwright suites cover every route as owner, role scoping, detail views/drawers/modals, and write flows for clients, measurements, appointments, commissions/payments, POS sales/returns/exchanges, stock adjustments, expenses, notifications, suppliers/purchase orders, cloth rolls/returns, tailor payouts, staff/roles, closings and supplier payments. The write suites change demo data, so run `npm run seed` afterwards to restore the deterministic dataset.

Production-mode verification uses a single-node replica set. Backup/restore, availability and performance evidence is indexed in `docs/evidence/README.md`; the full defect and requirement result is in `docs/SRS_AUDIT.md`.

## Documentation

- `docs/REDESIGN.md` — light house design direction, phases and interaction notes
- `docs/BRAND.md` — custom monogram, asset paths and logo usage
- `docs/PHOTOGRAPHY.md` — local photography register, sources and replacement rules
- `docs/ARCHITECTURE.md` — stack, folder map, collections, data rules
- `docs/WORKFLOWS.md` — end-to-end operational workflows
- `docs/ROLES_PERMISSIONS.md` — role matrix and guardrails
- `docs/CHECKLIST.md` — SRS requirement status, verification and known boundaries
- `docs/SRS_AUDIT.md` — requirement-by-requirement audit and remediation result
- `docs/OPERATIONS.md` — backup/restore, retention, monitoring and incident runbook
- `docs/evidence/README.md` — verification evidence index (includes `portal-client.txt` for the client portal and messaging checks)

## Known boundaries

- Notifications are **simulated** until WhatsApp/SMS/email provider credentials, sender identities and template approvals are supplied. The UI states this explicitly.
- The client portal is invite-only: there is no public registration. Client portal accounts are separate from staff users and are provisioned by staff; in this demo the temporary password is shown once to staff and the invite is logged as simulated delivery. Client self-service password reset is not wired yet.
- Invoice PDF is browser print-to-PDF; a branded server-side PDF worker needs sign-off.
- Final statutory GSTIN/PAN/address, tax rates and invoice terms need CA confirmation.
- Payment-gateway refunds, multi-branch transfers, native apps and e-invoice/e-way bill are outside the current scope.
- Staff password resets are performed inside the house by an authorised owner/manager; email reset delivery is not connected.
- Automated backups, retention, restore verification and health monitoring are implemented; production hosting, TLS termination, off-site storage and agreed RPO/RTO remain deployment/client decisions.
