# Operations, Backup & Monitoring Runbook

**Last verified:** 14 December 2026  
**Scope:** Single-branch Automora Atelier deployment (API + MongoDB). Hosting, RPO and RTO remain client decisions; the controls below are implemented and locally verified.

## 1. Health endpoint and monitoring

`GET /api/health` is public, unauthenticated and safe to poll.

- `200` with `data.status = "ok"` — API process up and MongoDB connected.
- `503` with `data.status = "degraded"` — MongoDB not connected.
- Reports: `service`, `environment`, `uptimeSeconds`, `database`, `transactions`, `time`.
- `transactions: "enabled"` means MongoDB is a replica set and atomic invoices/returns/payments are available. `standalone-fallback` is development-only; production refuses to start in that state.

Recommended production monitor:

- Poll every 60 seconds from outside the API host.
- Alert after 2 consecutive failures or any `503`.
- Alert on p95 health latency above 2 seconds.
- Monitor disk, memory, MongoDB replica-set health and backup job completion separately.
- Retain health samples for at least 35 days so the monthly 99.5% target can be calculated.

Reproducible sampler:

```powershell
$env:API_URL="https://api.example.com/api"
$env:SAMPLES="200"
$env:INTERVAL_MS="1000"
npm --prefix server run monitor:availability
```

The script writes JSON evidence to `docs/evidence/availability-*.json` and exits non-zero below the 99.5% target. A local/staging run is not a substitute for continuous production monitoring.

## 2. Automated backups

Script: `server/scripts/backup.mjs`  
Command: `npm --prefix server run backup`  
Default destination: `server/backups/` (override with `BACKUP_DIR`)  
Default retention: 14 snapshots (override with `BACKUP_RETENTION`)

Each snapshot contains:

- One gzip-compressed EJSON file per MongoDB collection, preserving ObjectId, Date and numeric types.
- Index metadata for every collection.
- `manifest.json` with document counts, byte sizes and SHA-256 checksums.
- `backups/latest.json` pointer used by the restore test.

The script is online and safe to run against a live database. It does not stop writes and does not require `mongodump`.

### Recommended schedule and retention

| Layer | Frequency | Suggested retention | Notes |
|---|---|---|---|
| Daily snapshot | 02:00 local time | 14 days | Default script retention |
| Weekly snapshot | Sunday 02:15 | 8 weeks | Run with `BACKUP_DIR=backups/weekly`, `BACKUP_RETENTION=8` |
| Monthly snapshot | 1st of month 02:30 | 12 months | Run with `BACKUP_DIR=backups/monthly`, `BACKUP_RETENTION=12` |
| Off-site copy | After each daily snapshot | Match source retention | Encrypted object storage in a different region/account |

Windows Task Scheduler example (adjust paths and account):

```powershell
schtasks /Create /TN "Automora backup" /SC DAILY /ST 02:00 /RU "SYSTEM" /TR "cmd /c cd /d C:\Automora\server && npm run backup"
```

Linux cron example:

```cron
0 2 * * * cd /srv/automora/server && /usr/bin/npm run backup >> /var/log/automora-backup.log 2>&1
```

Retention is a technical default, not a client-approved policy. Final retention, encryption keys, storage location and RPO must be confirmed by the client. Suggested starting point for discussion: **RPO 24 hours, RTO 4 hours**, subject to hosting choice.

### Backup failure handling

- Alert if the daily job does not produce a new `automora-*` directory.
- Alert if `manifest.totalDocuments` drops by more than an agreed threshold versus the prior day.
- Never delete the last known-good off-site snapshot automatically.
- Test restore after any schema change, driver upgrade or MongoDB upgrade.

## 3. Restore verification

Script: `server/scripts/restore-test.mjs`  
Command: `npm --prefix server run restore:test`

The script:

1. Reads the latest snapshot (or `--dir backups/automora-...`).
2. Verifies every archive file against its SHA-256 checksum.
3. Restores into `automora_atelier_restore_test` (override with `RESTORE_DB`).
4. Recreates every non-`_id` index, including text indexes and their weights.
5. Compares restored document counts with the manifest.
6. Verifies every restored non-cancelled invoice satisfies `total − returnedAmount − paid = balance`.
7. Drops the scratch database only when all checks pass.

**Verified result — 14 December 2026:**

```text
PASS · 558 documents restored across 27 collections
PASS · invoice ledger invariant · 0 drift
Scratch database "automora_atelier_restore_test" dropped after verification.
```

Keep the scratch database for inspection with `KEEP_RESTORE=1`. A failed restore keeps the scratch database automatically.

### Production restore drill

1. Take a fresh backup immediately before the drill.
2. Restore to an isolated database/server — never over the live database.
3. Run the count, index and ledger checks above.
4. Sign in with a test account against a staging API pointed at the restored database.
5. Spot-check invoice, return, tailoring, fabric and payout records.
6. Record elapsed restore time; compare with the agreed RTO.
7. Destroy the scratch database after sign-off.

## 4. Availability measurement

SRS target: **99.5% monthly**, subject to hosting, maintenance windows and third-party dependencies.

Calculation: `healthy samples ÷ total samples × 100`. A sample is healthy only when `/api/health` returns HTTP 200 and `data.status = "ok"`.

Evidence from the local production-mode run is stored in `docs/evidence/availability-*.json`. **Verified 14 December 2026:** 200/200 healthy samples (100%), p50 2 ms, p95 5 ms, p99 8 ms. This proves the sampler and health endpoint work; it does **not** prove a monthly production SLA. Production evidence requires an external monitor running continuously for at least 30 days.

Excluded from the calculation only when announced in advance: approved maintenance windows and third-party outages outside the house's control. All other downtime counts.

## 5. Performance verification

SRS target: common screens respond in **under two seconds** under normal agreed load.

Script: `server/scripts/performance.mjs`  
Command: `npm --prefix server run test:performance`

Defaults: 60 requests per endpoint, concurrency 10, authenticated Owner session, p95 must be below 2,000 ms. Evidence is written to `docs/evidence/performance-*.json`.

Endpoints covered: dashboard, products, invoices, measurements, production board, reports and finance.

**Verified 14 December 2026:** 60 requests per endpoint at concurrency 10. All 7/7 endpoints passed; p95 ranged from 31 ms (products) to 167 ms (dashboard), with reports at 130 ms and finance at 58 ms. This is a local single-instance check. Production sizing must repeat it against agreed realistic product/customer volumes, hosting and network conditions.

## 6. Incident response

| Symptom | First checks | Action |
|---|---|---|
| Health returns 503 | MongoDB process, replica-set primary, network, disk | Restore database availability; confirm replica-set health; restart API only after DB is primary |
| API process down | Process manager/service log, port, environment secrets | Restart; if repeated, capture logs and roll back the last deployment |
| Backup failed | Disk space, MongoDB credentials, network | Re-run manually; preserve previous snapshot; investigate before next scheduled run |
| Restore test failed | Checksum, target database permissions, index errors | Keep scratch database, do not overwrite production, escalate with manifest and failing collection |
| p95 above 2 s | Mongo slow queries, host CPU/memory, request volume | Capture evidence, add missing indexes, scale hosting, re-run benchmark |
| Suspected token/session compromise | `tokenVersion`/`refreshJti`, audit log, login history | Rotate secrets, increment `tokenVersion`, force re-login, review audit events |

## 7. Production prerequisites still owned by the client

- HTTPS hosting and managed MongoDB (replica set required).
- Secret manager for JWT secrets; never reuse development secrets.
- Off-site encrypted backup storage and retention approval.
- External uptime monitor, alert destination and on-call owner.
- Confirmed RPO/RTO and maintenance-window policy.
- CA-confirmed GST/statutory values and notification provider credentials.

## 8. Evidence index

| Evidence | Location |
|---|---|
| Backup/restore runbook | `docs/OPERATIONS.md` |
| Backup snapshots | `server/backups/automora-*` (local; excluded from source control) |
| Restore test result | Section 3 above; re-run with `npm --prefix server run restore:test` |
| Availability samples | `docs/evidence/availability-*.json` |
| Performance benchmark | `docs/evidence/performance-*.json` |
| Security/RBAC audit | `server/scripts/audit-rbac.mjs` output |
| Financial regression | `server/scripts/regression-finance.mjs` output |
| Operations regression | `server/scripts/regression-operations.mjs` output |
