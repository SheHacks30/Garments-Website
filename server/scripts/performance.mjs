/**
 * Authenticated performance verification against the SRS target:
 * common screens should respond under two seconds at normal load.
 *
 *   API_URL=http://localhost:5002/api REQUESTS=60 CONCURRENCY=10 npm --prefix server run test:performance
 */
import fs from 'node:fs';
import path from 'node:path';

const api = process.env.API_URL || 'http://localhost:5000/api';
const password = process.env.SEED_DEMO_PASSWORD || 'Automora@2026';
const requests = Math.max(5, Number(process.env.REQUESTS || 60));
const concurrency = Math.max(1, Number(process.env.CONCURRENCY || 10));
const targetMs = Number(process.env.PERFORMANCE_TARGET_MS || 2000);
const evidenceDir = path.resolve(process.env.EVIDENCE_DIR || path.join(process.cwd(), '..', 'docs', 'evidence'));
const endpoints = ['/dashboard', '/products?limit=100', '/invoices?limit=50', '/customers/measurements', '/production/board', '/reports', '/finance'];

const percentile = (sorted, value) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((value / 100) * sorted.length) - 1))];

async function login() {
  const response = await fetch(`${api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@automora.house', password }),
  });
  if (!response.ok) throw new Error(`Login failed: HTTP ${response.status}`);
  const cookies = (response.headers.getSetCookie?.() || []).map((row) => row.split(';')[0]).join('; ');
  if (!cookies) throw new Error('Login returned no session cookies');
  return cookies;
}

async function measure(path, cookie) {
  const latencies = [];
  const statuses = new Map();
  let cursor = 0;
  const started = performance.now();

  async function worker() {
    while (cursor < requests) {
      const index = cursor;
      cursor += 1;
      const requestStart = performance.now();
      try {
        const response = await fetch(`${api}${path}`, {
          headers: { cookie },
          signal: AbortSignal.timeout(15000),
        });
        await response.arrayBuffer();
        statuses.set(response.status, (statuses.get(response.status) || 0) + 1);
      } catch (error) {
        const key = error.name === 'TimeoutError' ? 'timeout' : 'network';
        statuses.set(key, (statuses.get(key) || 0) + 1);
      }
      latencies.push(performance.now() - requestStart);
      if (index + 1 === requests) break;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const durationMs = performance.now() - started;
  latencies.sort((a, b) => a - b);
  const failures = [...statuses.entries()].filter(([status]) => status !== 200).reduce((sum, [, count]) => sum + count, 0);
  return {
    path,
    requests,
    concurrency,
    durationMs: Math.round(durationMs),
    requestsPerSecond: Math.round((requests / (durationMs / 1000)) * 10) / 10,
    statuses: Object.fromEntries(statuses),
    failures,
    latencyMs: {
      min: Math.round(latencies[0]),
      p50: Math.round(percentile(latencies, 50)),
      p95: Math.round(percentile(latencies, 95)),
      p99: Math.round(percentile(latencies, 99)),
      max: Math.round(latencies[latencies.length - 1]),
    },
  };
}

async function main() {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const cookie = await login();

  // Warm the endpoints and JIT before measuring.
  for (const endpoint of endpoints) {
    await fetch(`${api}${endpoint}`, { headers: { cookie } }).then((response) => response.arrayBuffer());
  }

  const results = [];
  console.log(`Performance · ${requests} requests/endpoint · concurrency ${concurrency} · target p95 < ${targetMs}ms\n`);
  for (const endpoint of endpoints) {
    const result = await measure(endpoint, cookie);
    results.push(result);
    console.log(
      `${result.failures ? 'FAIL' : 'PASS'}  ${endpoint.padEnd(26)} p50 ${String(result.latencyMs.p50).padStart(4)}ms · p95 ${String(result.latencyMs.p95).padStart(4)}ms · p99 ${String(result.latencyMs.p99).padStart(4)}ms · ${result.requestsPerSecond} req/s${result.failures ? ` · ${result.failures} failures` : ''}`,
    );
  }

  const failed = results.filter((row) => row.failures > 0 || row.latencyMs.p95 >= targetMs);
  const report = {
    targetMs,
    startedAt,
    finishedAt: new Date().toISOString(),
    api,
    requests,
    concurrency,
    passed: failed.length === 0,
    endpoints: results,
    note: 'Local single-instance benchmark. Production sizing should repeat this against agreed realistic volumes and hosting.',
  };
  const file = path.join(evidenceDir, `performance-${startedAt.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`\n${failed.length ? 'FAIL' : 'PASS'} · ${results.length - failed.length}/${results.length} endpoints within target`);
  console.log(`evidence: ${file}`);
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error('[performance] Failed:', error);
  process.exit(1);
});
