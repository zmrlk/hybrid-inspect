// Seeds the `parts` collection from public/demo/parts.json (PartLine from src/lib/contracts.ts plus `fits`, the pump models a part fits).
//
// Emulator:   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed/parts.mjs
// Production: node scripts/seed/parts.mjs   (token from `gcloud auth print-access-token`)
//
// Uses the Firestore REST API with admin credentials because the rules forbid client writes to `parts`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID ?? 'carnet-c6be0';
const file = process.argv[2] ?? new URL('../../public/demo/parts.json', import.meta.url);
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const parts = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(parts) || parts.length === 0) throw new Error('parts.json must be a non-empty array');
for (const p of parts) {
  const valid = typeof p.partNumber === 'string' && /^[A-Za-z0-9-]+$/.test(p.partNumber)
    && typeof p.name === 'string' && p.name !== ''
    && Number.isInteger(p.inStock) && p.inStock >= 0
    && typeof p.priceEur === 'number' && p.priceEur >= 0
    && Array.isArray(p.fits) && p.fits.every((f) => typeof f === 'string');
  if (!valid) throw new Error(`invalid part: ${JSON.stringify(p)}`);
}

const base = emulator ? `http://${emulator}/v1` : 'https://firestore.googleapis.com/v1';
const database = `projects/${PROJECT_ID}/databases/(default)`;
// The emulator treats the `owner` bearer token as an admin and skips the rules.
const token = emulator ? 'owner' : execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();

const writes = parts.map((p) => ({
  update: {
    name: `${database}/documents/parts/${p.partNumber}`,
    fields: {
      partNumber: { stringValue: p.partNumber },
      name: { stringValue: p.name },
      inStock: { integerValue: String(p.inStock) },
      priceEur: { doubleValue: p.priceEur },
      fits: { arrayValue: { values: p.fits.map((f) => ({ stringValue: f })) } },
    },
  },
}));

const res = await fetch(`${base}/${database}/documents:commit`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ writes }),
});
if (!res.ok) throw new Error(`Firestore commit failed: HTTP ${res.status} ${await res.text()}`);
console.log(`seeded ${writes.length} parts into ${emulator ? 'emulator' : PROJECT_ID}`);
