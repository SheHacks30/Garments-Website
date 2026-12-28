# Role and Permission Matrix

**Verified against the running application on 18 December 2026.** Six staff roles from SRS section 4, plus a separate client-portal account type added at the client's request. Permissions are enforced by API middleware and mirrored in navigation/actions. Evidence and defect status are in [`SRS_AUDIT.md`](./SRS_AUDIT.md).

## Audit corrections applied

- Tailor measurement lists now contain **only clients on that tailor's assigned job cards**.
- A tailor can create an appointment **only for an assigned client**; the appointment is forced to that tailor's own bench, and reassignment by the tailor is blocked. The booking modal lists only the tailor's 5 assigned clients from the 16-client seed book; Sales keeps the full book.
- Accountant customer 360 omits measurement values unless the role holds `measurements.view`; direct measurement endpoints return 403.
- Measurement lists for tailors are scoped server-side, not only hidden in the UI.
- Tailor and Inventory hold **read-only `customers.view`**: they can open the client directory and see contact details, preferences and notes, but receive no financial stats, invoices or payments without `sales.view`/`finance.view`. Tailor measurements, orders and appointments remain assigned-bench scoped, and an unassigned client detail returns `measurementsRestricted=true` plus `assignedToTailor=false`.
- Partial client updates preserve omitted fields; create-time defaults are never applied to a PATCH. Edits invalidate the client directory, customer 360, measurement book and dashboard caches.
- Fabric returns and tailor payouts are dedicated permissions-backed workflows:
  - `POST /tailoring/:id/fabric/return` requires `fabrics.manage`.
  - `POST /invoices/:id/exchanges` requires `sales.return`.
  - `GET /finance/tailor-payouts` and `/finance/tailor-options` require `finance.view`; `POST /finance/tailor-payouts` requires `finance.manage`.
- **Client portal accounts** are separate from staff `users` and `roles`: `ClientAccount` documents link 1:1 to a Customer and carry the fixed scope `portal.view`. Client tokens are rejected by every staff endpoint (403); staff tokens are rejected by portal endpoints (403). Owners, managers and sales (holders of `customers.manage`) see the portal login and active state on the client record but never the password hash.
- **Messaging** is scoped per bespoke order: clients can write to the tailor assigned to their own active/completed order; tailors see threads only for orders currently on their bench; owners/managers/sales cannot open the tailor message desk (`/api/messages` is tailor-only).

Permission findings still awaiting client sign-off:

- Manager `finance.view` is granted although the SRS names financial reports for Owner and Accountant only.
- Accountant `finance.approve` is granted but no endpoint consumes it.
- Discount ceilings (Owner 100%, Manager 25%, Sales 5%) are implemented but not specified in the SRS.
- Return/exchange approval is role-gated, not a separate two-step queue.

## Matrix

| Capability | Owner | Manager | Sales | Inventory | Tailor | Accountant |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Dashboard (role-scoped) | Yes | Yes | Yes | Yes | No | Yes |
| Products - view | Yes | Yes | Yes | Yes | No | Yes |
| Products - manage | Yes | Yes | No | Yes | No | No |
| Inventory - view | Yes | Yes | Stock only | Yes | No | Yes |
| Inventory - receive | Yes | Yes | No | Yes | No | No |
| Inventory - request adjustment | Yes | Yes | No | Yes | No | No |
| Inventory - approve adjustment | Yes | Yes | No | No | No | No |
| POS / create invoice | Yes | Yes | Yes | No | No | No |
| Discount ceiling | 100% | 25% | 5% | - | - | - |
| Invoices/credit notes - view | Yes | Yes | Yes | No | No | Yes |
| Returns - approve | Yes | Yes | No | No | No | No |
| Exchanges - approve | Yes | Yes | No | No | No | No |
| Customers - view | Yes | Yes | Yes | Yes (read-only) | Yes (read-only) | Yes |
| Customer financials (stats, invoices, payments) | Yes | Yes | Yes | No | No | Yes |
| Customers - manage | Yes | Yes | Yes | No | No | No |
| Measurements - capture/update | Yes | Yes | Yes | No | No | No |
| Measurements - view | Yes | Yes | Yes | No | Assigned clients only | No |
| Tailoring - view | Yes | Yes | Yes | No | Assigned only | Yes |
| Tailoring - book/manage | Yes | Yes | Yes | No | No | No |
| Appointments - create/update | Yes | Yes | Yes | No | Assigned clients only, own bench | No |
| Production - view | Yes | Yes | No | No | Assigned only | No |
| Production - update stage | Yes | Yes | No | No | Assigned only | No |
| Tailors - manage/assign | Yes | Yes | No | No | No | No |
| Tailor payouts - view | Yes | Yes | No | No | No | Yes |
| Tailor payouts - record | Yes | Yes | No | No | No | Yes |
| Fabric - view | Yes | Yes | Yes | Yes | No | No |
| Fabric - manage/reserve/issue | Yes | Yes | No | Yes | No | No |
| Fabric - return issued metres | Yes | Yes | No | Yes | No | No |
| Fabric consumption/wastage | Yes | Yes | No | Yes | No | No |
| Suppliers / purchases - view | Yes | Yes | No | Yes | No | Yes |
| Suppliers / purchases - manage | Yes | Yes | No | Yes | No | No |
| Finance - view | Yes | Yes | No | No | No | Yes |
| Record payments/expenses | Yes | Yes | Collect via POS only | No | No | Yes |
| Reports | Yes | Yes | No | Inventory + operations | No | Yes |
| Notifications - manage/send | Yes | Yes | Yes | Yes | No | Yes |
| Users / permissions | Yes | No | No | No | No | No |
| Company / tax settings | Yes | No | No | No | No | No |
| Audit log | Yes | No | No | No | No | No |
| Client messages desk (`/messages`) | No | No | No | No | Assigned orders only | No |
| Provision client portal login | Yes | Yes | Yes | No | No | No |

## Client portal (separate account type)

The client portal is **not a seventh staff role**. Portal accounts live in `clientaccounts`, linked to one Customer, with only `portal.view`. Clients sign in through the same `/login` page and are sent to `/portal`; staff are redirected back to their own workspace if they open a portal route.

| Capability | Client portal account | Assigned tailor (staff) | Owner / Manager / Sales |
|---|:---:|:---:|:---:|
| Sign in on `/login` | Own portal login | Yes | Yes |
| View own customer record / order book | Own record only | Client directory (read-only) | Full client book |
| View bespoke order detail (style, cloth, measurements, stages, tailor) | Own orders | Assigned orders | All |
| View prices, payments, balances, invoices, receipts | Own orders only | No (no financial permission) | Yes |
| Message a tailor on an order | Own order with active/completed job card and assigned tailor | — | — |
| Read/reply to client messages | Own thread only | Assigned-bench orders only | No |
| Unread message badge | Client nav (`/portal`) | Staff nav (`/messages`) | No |

Auto-provisioning: creating a client (`POST /api/customers`, permission `customers.manage`) creates the `ClientAccount` immediately. In demo mode the login and one-time password (`Client@` + last 4 mobile digits, falling back to a synthetic `@client.automora.house` address if the client has no usable email) are shown in a copyable invite panel; only the bcrypt hash is stored and a simulated invite is written to the notification log. Seeded clients use the standard demo password `Automora@2026`.

## Verification

- `server/scripts/audit-rbac.mjs` - **259/259 checks pass** against the running API.
- Includes explicit negative checks for all six roles, refresh-token replay, validation errors, demo endpoint removal, accountant measurement confidentiality, tailor scope, read-only client-directory redaction, client updates visible to all six roles, and nine client-portal checks (client login, own-only order book, own-order messages, staff endpoint denial, foreign-order message 404, client refresh rotation/replay, staff/portal token separation, tailor-only message desk and bench-scoped threads).
- Defect status and client decisions are tracked in [`SRS_AUDIT.md`](./SRS_AUDIT.md).
