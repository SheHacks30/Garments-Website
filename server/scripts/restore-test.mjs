/**
 * Real restore verification for the EJSON backup format.
 *
 * Restores the latest (or a named) snapshot into a scratch database, recreates
 * every index, compares document counts and checks invoice ledger invariants.
 * The scratch database is dropped only when every check passes.
 *
 *   npm --prefix server run restore:test
 *   npm --prefix server run restore:test -- --dir backups/automora-...
 *   KEEP_RESTORE=1 npm --prefix server run restore:test
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import readline from 'node:readline';
import mongodb from 'mongodb';
import { EJSON } from 'bson';
import { env } from '../src/config/env.js';

const { MongoClient } = mongodb;

const uri = process.env.MONGODB_URI || env.mongoUri;
const backupRoot = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
const keep = process.env.KEEP_RESTORE === '1';

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function resolveManifest() {
  const argIndex = process.argv.indexOf('--dir');
  const explicit = argIndex > -1 ? process.argv[argIndex + 1] : process.argv[2];
  if (explicit) {
    const directory = path.resolve(explicit);
    const manifestPath = path.join(directory, 'manifest.json');
    if (!fs.existsSync(manifestPath)) throw new Error(`No manifest found in ${directory}`);
    return { directory, manifestPath };
  }
  const latestPath = path.join(backupRoot, 'latest.json');
  if (!fs.existsSync(latestPath)) throw new Error('No latest.json pointer found. Run the backup first.');
  const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
  return { directory: latest.directory, manifestPath: latest.manifest };
}

async function main() {
  const { directory, manifestPath } = resolveManifest();
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const targetName = process.env.RESTORE_DB || `${manifest.database}_restore_test`;

  console.log(`[restore] ${manifest.createdAt} · ${directory}`);
  console.log(`[restore] target database: ${targetName}`);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const target = client.db(targetName);
  await target.dropDatabase();

  let failed = false;
  const results = [];
  for (const entry of manifest.collections) {
    const file = path.join(directory, entry.file);
    if (!fs.existsSync(file)) throw new Error(`Missing backup file: ${entry.file}`);
    const checksum = sha256(file);
    if (checksum !== entry.sha256) throw new Error(`Checksum mismatch for ${entry.file}`);

    const stream = fs.createReadStream(file).pipe(zlib.createGunzip());
    const reader = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let batch = [];
    let inserted = 0;
    for await (const line of reader) {
      if (!line.trim()) continue;
      batch.push(EJSON.parse(line));
      if (batch.length >= 500) {
        await target.collection(entry.name).insertMany(batch, { ordered: false });
        inserted += batch.length;
        batch = [];
      }
    }
    if (batch.length) {
      await target.collection(entry.name).insertMany(batch, { ordered: false });
      inserted += batch.length;
    }

    const actual = await target.collection(entry.name).countDocuments();
    const countOk = actual === entry.count;
    for (const index of entry.indexes || []) {
      if (index.name === '_id_') continue;
      const options = { name: index.name };
      if (index.unique) options.unique = true;
      if (index.sparse) options.sparse = true;
      if (index.expireAfterSeconds !== undefined) options.expireAfterSeconds = index.expireAfterSeconds;
      if (index.partialFilterExpression) options.partialFilterExpression = index.partialFilterExpression;
      if (index.weights) options.weights = index.weights;
      if (index.default_language) options.default_language = index.default_language;
      if (index.language_override) options.language_override = index.language_override;
      if (index.collation) options.collation = index.collation;
      if (index.textIndexVersion !== undefined) options.textIndexVersion = index.textIndexVersion;
      await target.collection(entry.name).createIndex(index.key, options);
    }
    results.push({ name: entry.name, expected: entry.count, actual, countOk, checksumOk: true });
    if (!countOk) failed = true;
  }

  if (manifest.collections.some((entry) => entry.name === 'invoices')) {
    const invoices = await target.collection('invoices').find({ status: { $ne: 'cancelled' } }).toArray();
    const drift = invoices.filter(
      (invoice) => Number(invoice.total || 0) - Number(invoice.returnedAmount || 0) - Number(invoice.paid || 0) !== Number(invoice.balance || 0),
    );
    results.push({
      name: 'invoice ledger invariant',
      expected: 0,
      actual: drift.length,
      countOk: drift.length === 0,
      checksumOk: true,
    });
    if (drift.length) failed = true;
  }

  for (const row of results) {
    console.log(
      `${row.countOk ? 'PASS' : 'FAIL'}  ${row.name.padEnd(28)} expected ${String(row.expected).padStart(7)} · restored ${String(row.actual).padStart(7)}`,
    );
  }

  if (failed) {
    console.error(`\n[restore] Verification failed. Scratch database "${targetName}" kept for inspection.`);
    await client.close();
    process.exit(1);
  }

  console.log(`\n[restore] PASS · ${manifest.totalDocuments} documents restored across ${manifest.collections.length} collections`);
  if (keep) {
    console.log(`[restore] KEEP_RESTORE=1 — "${targetName}" retained.`);
  } else {
    await target.dropDatabase();
    console.log(`[restore] Scratch database "${targetName}" dropped after verification.`);
  }
  await client.close();
}

main().catch((error) => {
  console.error('[restore] Failed:', error);
  process.exit(1);
});
