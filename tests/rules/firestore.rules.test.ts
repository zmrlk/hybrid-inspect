import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, setDoc, terminate, updateDoc, type Firestore,
} from 'firebase/firestore';

const PROJECT_ID = 'carnet-c6be0';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const apps: FirebaseApp[] = [];

function client(uid: string | null): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `client-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid, user_id: uid } } : {});
  return db;
}

async function denied(op: Promise<unknown>): Promise<void> {
  await expect(op).rejects.toMatchObject({ code: 'permission-denied' });
}

const inspection = (ownerUid: string) => ({
  ownerUid,
  version: '1',
  card: { equipment: 'HX-200 heat pump', serialNumber: 'HX200-0001', symptom: 'Grinding noise', workDone: null, nextStep: null, severity: 'MEDIUM' },
  imageSha256: 'a'.repeat(64),
  approvedAt: '2026-11-27T12:00:00.000Z',
  privacyCheck: 'technician_confirmed',
});

let owner: Firestore;
let other: Firestore;
let anonymous: Firestore;

beforeAll(async () => {
  // Wipes only the emulator, so each run starts empty.
  await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  owner = client('owner-uid');
  other = client('other-uid');
  anonymous = client(null);
  await setDoc(doc(owner, 'inspections/i1'), inspection('owner-uid'));
});

afterAll(async () => {
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('inspections', () => {
  it('lets the owner read and update their inspection', async () => {
    expect((await getDoc(doc(owner, 'inspections/i1'))).data()?.ownerUid).toBe('owner-uid');
    await updateDoc(doc(owner, 'inspections/i1'), { verdict: { status: 'COVERED' } });
  });

  it('denies writing a document owned by someone else', async () => {
    await denied(setDoc(doc(other, 'inspections/i2'), inspection('owner-uid')));
    await denied(updateDoc(doc(other, 'inspections/i1'), { version: '2' }));
    await denied(deleteDoc(doc(other, 'inspections/i1')));
  });

  it('denies reading another user’s inspection and any unauthenticated access', async () => {
    await denied(getDoc(doc(other, 'inspections/i1')));
    await denied(getDoc(doc(anonymous, 'inspections/i1')));
    await denied(setDoc(doc(anonymous, 'inspections/i3'), inspection('owner-uid')));
  });

  it('denies fields outside the allowed list, such as a raw photo', async () => {
    await denied(setDoc(doc(owner, 'inspections/i4'), { ...inspection('owner-uid'), rawImage: 'data:image/jpeg;base64,AAAA' }));
    await denied(updateDoc(doc(owner, 'inspections/i1'), { note: 'free text' }));
    await denied(setDoc(doc(owner, 'inspections/i5'), { ...inspection('owner-uid'), privacyCheck: 'skipped' }));
  });

  it('denies handing an inspection over to another owner', async () => {
    await denied(updateDoc(doc(owner, 'inspections/i1'), { ownerUid: 'other-uid' }));
  });
});

describe('parts', () => {
  it('is readable when signed in and never writable from the client', async () => {
    await getDoc(doc(owner, 'parts/HX-CMP-01'));
    await denied(getDoc(doc(anonymous, 'parts/HX-CMP-01')));
    await denied(setDoc(doc(owner, 'parts/HX-CMP-01'), { name: 'Compressor' }));
  });
});
