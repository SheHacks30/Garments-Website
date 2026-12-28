/**
 * Automated MongoDB backup using the official Node driver.
 *
 * Creates a compressed, typed (EJSON) snapshot per collection, including index
 * metadata, a SHA-256 checksum for every archive file and a manifest. Old local
 * snapshots are pruned according to BACKUP_RETENTION (default 14).
 *
 * Schedule this script daily with Task Scheduler/cron. Example:
 *   npm --prefix server run backup
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import mongodb from 'mongodb';
import { EJSON } from 'bson';
import { env } from '../src/config/env.js';

const { MongoClient } = mongodb;

const uri = process.env.MONGODB_URI || env.mongoUri;
const backupRoot = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
const retention = Math.max(1, Number(process.env.BACKUP_RETENTION || 14));

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const directory = path.join(backupRoot, `automora-${stamp}`);

function redact(value) {
  return String(value).replace(/\/\/([^/@]+)@/, '//***@');
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function pruneSnapshots() {
  const entries = fs
    .readdirSync(backupRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('automora-'))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  const stale = entries.slice(retention);
  for (const name of stale) {
    fs.rmSync(path.join(backupRoot, name), { recursive: true, force: true });
  }
  return stale;
}

async function main() {
  fs.mkdirSync(directory, { recursive: true });
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  const db = client.db();

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const manifest = {
    format: 'automora-ejson-v1',
    createdAt: new Date().toISOString(),
    database: db.databaseName,
    source: redact(uri),
    collections: [],
  };

  for (const { name } of collections.sort((a, b) => a.name.localeCompare(b.name))) {
    const fileName = `${name}.jsonl.gz`;
    const target = path.join(directory, fileName);
    const collection = db.collection(name);
    const indexes = await collection.indexes().catch(() => []);
    const total = await collection.countDocuments();

    async function* lines() {
      const cursor = collection.find({}, { batchSize: 500 });
      for await (const document of cursor) {
        yield `${EJSON.stringify(document, { relaxed: false })}\n`;
      }
    }

    await pipeline(lines(), zlib.createGzip({ level: 9 }), fs.createWriteStream(target));
    const bytes = fs.statSync(target).size;
    manifest.collections.push({
      name,
      file: fileName,
      count: total,
      bytes,
      sha256: sha256(target),
      indexes,
    });
    console.log(`  ${name.padEnd(28)} ${String(total).padStart(7)} docs  ${(bytes / 1024).toFixed(1)} KiB`);
  }

  await client.close();
  manifest.totalDocuments = manifest.collections.reduce((sum, entry) => sum + entry.count, 0);
  fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(
    path.join(backupRoot, 'latest.json'),
    JSON.stringify({ directory, manifest: path.join(directory, 'manifest.json'), createdAt: manifest.createdAt }, null, 2),
  );
  const removed = pruneSnapshots();

  console.log(
    `\nBackup complete · ${directory}\n${manifest.collections.length} collections · ${manifest.totalDocuments} documents · retention ${retention} · pruned ${removed.length}`,
  );
}

main().catch((error) => {
  console.error('[backup] Failed:', error);
  process.exit(1);
});
