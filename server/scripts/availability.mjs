/**
 * Availability sampler and evidence writer.
 *
 * Polls /api/health on a fixed cadence and computes the successful-sample
 * percentage against the SRS 99.5% monthly target. A production deployment
 * should run this continuously from an external monitor; this script supplies
 * reproducible local/staging evidence.
 *
 *   API_URL=http://localhost:5002/api SAMPLES=200 INTERVAL_MS=1000 npm --prefix server run monitor:availability
 */
import fs from 'node:fs';
import path from 'node:path';

const api = process.env.API_URL || 'http://localhost:5000/api';
const samples = Math.max(1, Number(process.env.SAMPLES || 200));
const intervalMs = Math.max(100, Number(process.env.INTERVAL_MS || 1000));
const timeoutMs = Math.max(500, Number(process.env.HEALTH_TIMEOUT_MS || 5000));
const target = Number(process.env.AVAILABILITY_TARGET || 99.5);
const evidenceDir = path.resolve(process.env.EVIDENCE_DIR || path.join(process.cwd(), '..', 'docs', 'evidence'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (sorted, value) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((value / 100) * sorted.length) - 1))];

async function probe() {
  const started = performance.now();
  try {
    const response = await fetch(`${api}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const latency = performance.now() - started;
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const healthy = response.ok && payload?.data?.status === 'ok';
    return { healthy, status: response.status, latency, payload, error: healthy ? null : payload?.data?.status || `HTTP ${response.status}` };
  } catch (error) {
    return { healthy: false, status: 0, latency: performance.now() - started, payload: null, error: error.message };
  }
}

async function main() {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const records = [];
  let successes = 0;
  let lastError = null;

  for (let index = 0; index < samples; index += 1) {
    const result = await probe();
    if (result.healthy) successes += 1;
    else lastError = result.error;
    records.push({ at: new Date().toISOString(), ok: result.healthy, status: result.status, latencyMs: Math.round(result.latency) });
    process.stdout.write(result.healthy ? '.' : 'X');
    if ((index + 1) % 50 === 0) process.stdout.write(` ${index + 1}/${samples}\n`);
    if (index < samples - 1) await sleep(intervalMs);
  }

  const durationMs = performance.now() - start;
  const latencies = records.map((row) => row.latencyMs).sort((a, b) => a - b);
  const successRate = Math.round((successes / samples) * 100000) / 1000;
  const report = {
    targetPercent: target,
    api,
    startedAt,
    finishedAt: new Date().toISOString(),
    samples,
    intervalMs,
    durationSeconds: Math.round(durationMs / 100) / 10,
    successes,
    failures: samples - successes,
    successRatePercent: successRate,
    downtimeSecondsEstimate: Math.round(((samples - successes) * intervalMs) / 100) / 10,
    latencyMs: {
      min: latencies[0],
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies[latencies.length - 1],
    },
    lastError,
    passed: successRate >= target,
    note: 'Local/staging sample only. Monthly 99.5% availability requires a continuous external monitor and hosting evidence.',
  };
  const file = path.join(evidenceDir, `availability-${startedAt.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...report, records }, null, 2));

  console.log(`\navailability ${successRate}% · ${successes}/${samples} healthy · target ${target}%`);
  console.log(`p50 ${report.latencyMs.p50}ms · p95 ${report.latencyMs.p95}ms · p99 ${report.latencyMs.p99}ms`);
  console.log(`evidence: ${file}`);
  if (!report.passed) process.exit(1);
}

main().catch((error) => {
  console.error('[availability] Failed:', error);
  process.exit(1);
});
