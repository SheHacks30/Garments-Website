# Verification Evidence Index

**Run date:** 18 December 2026  
**Environment:** Windows local development host. Current RBAC/client-visibility/client-portal and Playwright checks ran against the development API on port 5000 (standalone MongoDB, local fallback) serving the built client from `client/dist`. Production-mode evidence was previously captured on port 5002 against a single-node MongoDB 9.0 replica set on port 27018 (`transactions=enabled`).

| Evidence | Result | File / command |
|---|---|---|
| Unit tests | 18/18 pass | `server/test/finance.unit.test.mjs`, `server/test/exchange.unit.test.mjs` |
| API smoke | 29/29 pass | `node server/scripts/smoke.mjs` |
| RBAC/security | 259/259 pass | `node server/scripts/audit-rbac.mjs` |
| Client visibility | 16/16 clients · 6/6 roles see updates · 0 financial leaks · 0 unassigned measurement values | RBAC client-visibility probes; tailor/inventory desktop + mobile Playwright |
| Client portal & messaging | Own-only order book/messages · 9 portal RBAC checks · invite flow · send/reply · desktop + mobile no overflow | `portal-client.txt`; `docs/screenshots/portal/`; `rbac-audit-client-visibility.txt` |
| Appointment modal scope | Tailor 5 assigned clients · Sales 16 · no overflow | Playwright modal check; `appointment-booking-scope.txt` |
| Workflow harness | 48/48 pass | `node server/scripts/audit-workflows.mjs` |
| Financial regression | 28/28 pass | `node server/scripts/regression-finance.mjs` |
| Operations regression | 27/27 pass | `node server/scripts/regression-operations.mjs` |
| Concurrency/atomicity | 7/7 pass | Return and collection race probes |
| Backup | 27 collections · 558 documents | `npm --prefix server run backup` |
| Restore test | 558 documents · 0 ledger drift | `npm --prefix server run restore:test` |
| Availability | 200/200 healthy · 100% · p95 5 ms | `availability-2026-12-14T16-32-43-059Z.json` |
| Performance | 7/7 endpoints · p95 31–167 ms | `performance-2026-12-14T16-36-14-236Z.json` |
| Production security | Demo 404 · validation 400 · no stack | `audit-rbac` production-mode run |
| Client build | Pass | `npm --prefix client run build`; latest build served by API on :5000; production-mode served on :5002 in the 14 Dec run |
| Playwright auth/UI | Pass | Login, refresh rotation, role redirects, exchange, payout, fabric return, accountant restriction; client portal login, client creation invite, client/tailor message send/reply desktop + mobile |
| Dependency audit | Pass | `npm audit --omit=dev` · 0 vulnerabilities (server and client) |

## Notes

- Availability and performance figures are local production-mode evidence, not a multi-node production SLA.
- Backup/restore/availability/performance rows are the 14 December 2026 production-mode baseline (27 collections / 558 documents) and were not re-run for the client-portal extension, which adds `clientaccounts` and `messages`.
- Integration/UI tests mutate demo data; re-seed afterwards with `npm run seed`.
- Detailed defect status is in [`../SRS_AUDIT.md`](../SRS_AUDIT.md); operations procedures are in [`../OPERATIONS.md`](../OPERATIONS.md).
