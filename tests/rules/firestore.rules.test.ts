import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Bytes, Timestamp, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, query, setDoc,
  terminate, updateDoc, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, permissionsFor, type RoleId } from '../../src/domain';
import { draftId } from '../../src/ai/action-draft/draft';
import { createFirestoreRepository } from '../../src/data/firestore/repository';
import type { AuditEvent, FieldAction } from '../../src/domain';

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

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');
const ip = example('case-3-industrial-pump-stop');

const inMs = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OWNER_ROLES: RoleId[] = ['net_admin', 'tech_owner'];

function membership(uid: string, roleIds: RoleId[], technicianId: string | null, joinCode: string | null = null) {
  const sides = [...new Set(DEFAULT_ROLES.filter((r) => roleIds.includes(r.id)).map((r) => r.side))];
  const companyId = [...hp.Technician, ...ip.Technician].find((t) => t.id === technicianId)?.companyId ?? null;
  return {
    ...net.Membership[0], uid, sides, roleIds, permissions: permissionsFor(roleIds), technicianId, companyId,
    grantedBy: null, joinCode,
  };
}

const audit = (id: string, uid: string, action: string, target: { kind: string; id: string }, roleIds = OWNER_ROLES, technicianId: string | null = 'tech_01') => ({
  ...ip.AuditEvent[0], id, action, target, actor: { uid, roleIds, technicianId },
});

const sharedCase = (overrides: Record<string, unknown> = {}) => ({ ...hp.SharedCase[0], ...overrides });
const SHA = hp.SharedCase[0].payload as { imageSha256: string };
const image = (size: number, sha256 = SHA.imageSha256, width = 1280) =>
  ({ jpeg: Bytes.fromUint8Array(new Uint8Array(size)), width, height: 960, sha256 });

/** Creates a sandbox the way the app does: one batch with the demo, the owner, roles and reference data. */
async function seed(db: Firestore, uid: string, demoId: string, expiresInMs = 3_600_000, extraStock = 0): Promise<void> {
  const b = writeBatch(db);
  const at = (path: string) => doc(db, `demos/${demoId}/${path}`);
  b.set(doc(db, `demos/${demoId}`), { ...net.Demo[0], id: demoId, ownerUid: uid, expiresAt: inMs(expiresInMs) });
  b.set(at(`memberships/${uid}`), membership(uid, OWNER_ROLES, 'tech_01'));
  for (const role of DEFAULT_ROLES) b.set(at(`roles/${role.id}`), role);
  b.set(at('networks/net_aurel'), net.Network[0]);
  b.set(at('companies/co_tech_01'), net.Company[0]);
  for (const t of [...hp.Technician, ...ip.Technician]) b.set(at(`technicians/${t.id}`), t);
  b.set(at(`devices/${hp.Device[0].id}`), hp.Device[0]);
  b.set(at(`devicePacks/${hp.DevicePack[0].id}`), hp.DevicePack[0]);
  b.set(at(`docLibrary/${hp.DocLibraryEntry[0].id}`), hp.DocLibraryEntry[0]);
  const fa = hp.FieldAction[0];
  b.set(at(`fieldActions/${fa.id}`), fa);
  b.set(at(`auditEvents/${fa.id}__approved`), audit(`${fa.id}__approved`, uid, 'fieldaction.approved', { kind: 'fieldAction', id: fa.id as string }));
  b.set(at(`workOrders/${hp.WorkOrder[0].id}`), hp.WorkOrder[0]);
  b.set(at(`visits/${hp.Visit[0].id}`), hp.Visit[0]);
  for (let i = 0; i < extraStock; i++) {
    b.set(at(`partStock/s${i}`), {
      id: `s${i}`, networkId: 'net_aurel', location: 'warehouse', ownerId: 'wh_main', partNumber: `P-${i}`, name: 'Part',
      qty: 1, priceEur: 1, fits: [], updatedAt: '2026-11-28T08:00:00Z',
    });
  }
  await b.commit();
}

/** The technician approves a case: shared record, masked image and audit entry in one batch. */
async function approveCase(db: Firestore, uid: string, demoId: string, c = sharedCase(), img: object | null = image(1000)) {
  const b = writeBatch(db);
  b.set(doc(db, `demos/${demoId}/cases/${c.id}`), c);
  b.set(doc(db, `demos/${demoId}/auditEvents/${c.id}__approved`), audit(`${c.id}__approved`, uid, 'payload.approved', { kind: 'case', id: c.id as string }));
  if (img) b.set(doc(db, `demos/${demoId}/cases/${c.id}/image/main`), img);
  return b.commit();
}

let ownerA: Firestore;
let ownerB: Firestore;
let phone: Firestore;
let tech2: Firestore;
let anonymous: Firestore;

beforeAll(async () => {
  // Wipes only the emulator, so each run starts empty.
  await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  ownerA = client('uid-owner-a');
  ownerB = client('uid-owner-b');
  phone = client('uid-phone-a');
  tech2 = client('uid-tech2-a');
  anonymous = client(null);
  await setDoc(doc(ownerA, 'inspections/i1'), inspection('uid-owner-a'));
});

afterAll(async () => {
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('demo sandbox', () => {
  it('is created with its seed in one batch, including 400 extra documents', async () => {
    await seed(ownerA, 'uid-owner-a', 'demo_a', 3_600_000, 400);
    await seed(ownerB, 'uid-owner-b', 'demo_b');
    expect((await getDoc(doc(ownerA, 'demos/demo_a/technicians/tech_01'))).exists()).toBe(true);
  });

  it('accepts an optional field action display code on a draft', async () => {
    const ref = doc(ownerA, 'demos/demo_a/fieldActions/example_draft');
    const { displayCode, ...action } = hp.FieldAction[0];
    await setDoc(ref, { ...action, id: ref.id, status: 'ai_draft', approvedBy: null });
    await updateDoc(ref, { displayCode });
    expect((await getDoc(ref)).data()?.displayCode).toBe('FA-104');
    await denied(updateDoc(ref, { displayCode: 104 }));
    await updateDoc(ref, { displayCode: 'A'.repeat(16) });
    await denied(updateDoc(ref, { displayCode: 'A'.repeat(17) }));
    await denied(updateDoc(ref, { extra: true }));
  });

  it('accepts optional field action thresholds and enforces their shape', async () => {
    const ref = doc(ownerA, 'demos/demo_a/fieldActions/example_thresholds');
    const { thresholds, ...action } = hp.FieldAction[0];
    await setDoc(ref, { ...action, id: ref.id, status: 'ai_draft', approvedBy: null });
    await updateDoc(ref, { thresholds });
    expect((await getDoc(ref)).data()?.thresholds).toEqual(thresholds);
    const [t] = thresholds as { source: { quote: string } }[];
    await updateDoc(ref, { thresholds: [] });
    await denied(updateDoc(ref, { thresholds: [{ ...t, op: 'eq' }] }));
    await denied(updateDoc(ref, { thresholds: [{ ...t, value: '8.0' }] }));
    await denied(updateDoc(ref, { thresholds: [{ ...t, extra: true }] }));
    await denied(updateDoc(ref, { thresholds: [{ ...t, source: { pdfPage: 0, quote: t.source.quote } }] }));
    await denied(updateDoc(ref, { thresholds: [t, t, t, t, t] }));
    await denied(updateDoc(ref, { thresholds: 'lt 8' }));
  });

  it('approves and withdraws an A6 draft drafted from the longest document id', async () => {
    // Through the repository, which checks every document against the contract before writing.
    const repo = createFirestoreRepository(ownerA, 'demo_a', 'uid-owner-a');
    const id = draftId('d'.repeat(64), '2026-11-28T13:59:59Z', 999);
    const draft = { ...hp.FieldAction[0], id, status: 'ai_draft', approvedBy: null } as unknown as FieldAction;
    await repo.put('fieldActions', draft);
    for (const status of ['approved', 'withdrawn'] as const) {
      const event = `${id}__${status}`;
      await repo.put('auditEvents', audit(event, 'uid-owner-a', `fieldaction.${status}`, { kind: 'fieldAction', id }) as AuditEvent);
      await repo.put('fieldActions', { ...draft, status, approvedBy: { engineerId: 'uid-owner-a', at: '2026-11-28T14:00:00Z' } });
    }
    expect((await repo.get('fieldActions', id))?.status).toBe('withdrawn');
    repo.close();
  });

  it('accepts stop rules with or without a display code and enforces its type and length', async () => {
    const { displayCode, ...rule } = ip.StopRule[0];
    const ref = doc(ownerA, 'demos/demo_a/stopRules/' + rule.id);
    await setDoc(ref, rule);
    await updateDoc(ref, { displayCode });
    expect((await getDoc(ref)).data()?.displayCode).toBe('SR-04');
    await updateDoc(ref, { displayCode: 'A'.repeat(16) });
    await denied(updateDoc(ref, { displayCode: 'A'.repeat(17) }));
    await denied(updateDoc(ref, { displayCode: 4 }));
  });

  it('refuses a demo owned by someone else, without an expiry or living longer than 7 days', async () => {
    const demo = { ...net.Demo[0], id: 'demo_x', expiresAt: inMs(60_000) };
    await denied(setDoc(doc(ownerA, 'demos/demo_x'), { ...demo, ownerUid: 'uid-owner-b' }));
    await denied(setDoc(doc(ownerA, 'demos/demo_x'), { ...demo, ownerUid: 'uid-owner-a', expiresAt: '2099-01-01T00:00:00Z' }));
    await denied(setDoc(doc(ownerA, 'demos/demo_x'), { ...demo, ownerUid: 'uid-owner-a', expiresAt: inMs(8 * 86_400_000) }));
    await denied(setDoc(doc(anonymous, 'demos/demo_x'), { ...demo, ownerUid: 'uid-owner-a' }));
  });

  it('isolates two sandboxes from each other', async () => {
    await denied(getDoc(doc(ownerB, 'demos/demo_a')));
    await denied(getDoc(doc(ownerB, 'demos/demo_a/technicians/tech_01')));
    await denied(getDocs(collection(ownerB, 'demos/demo_a/roles')));
    await denied(getDoc(doc(ownerB, 'demos/demo_a/memberships/uid-owner-a')));
    await denied(setDoc(doc(ownerB, 'demos/demo_a/memberships/uid-owner-b'), membership('uid-owner-b', OWNER_ROLES, 'tech_01')));
    await denied(setDoc(doc(ownerB, 'demos/demo_a/technicians/tech_99'), { ...hp.Technician[0], id: 'tech_99' }));
    await denied(approveCase(ownerB, 'uid-owner-b', 'demo_a'));
    await denied(getDoc(doc(ownerA, 'demos/demo_b/networks/net_aurel')));
  });

  it('lets nobody list sandboxes or read join codes', async () => {
    await denied(getDocs(collection(ownerA, 'demos')));
    await denied(getDocs(collection(ownerA, 'demos/demo_a/joinCodes')));
  });
});

describe('shared case', () => {
  it('accepts an approved record with its matching masked image and audit entry', async () => {
    await approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase(), image(716_800));
    const img = await getDoc(doc(ownerA, `demos/demo_a/cases/${hp.SharedCase[0].id}/image/main`));
    expect(img.data()?.sha256).toBe(SHA.imageSha256);
  });

  it('refuses a raw field on the case or inside the approved payload', async () => {
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_raw1', rawNote: 'Customer Jan, 600 100 200' }), null));
    const payload = { ...(hp.SharedCase[0].payload as object), rawPhoto: 'data:image/jpeg;base64,AAAA' };
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_raw2', payload }), null));
    const card = { ...((hp.SharedCase[0].payload as { card: object }).card), note: 'free text' };
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_raw3', payload: { ...(hp.SharedCase[0].payload as object), card } }), null));
  });

  it('refuses an image over the byte budget, over 1280 px or with another hash', async () => {
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_big' }), image(716_801)));
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_wide' }), image(1000, SHA.imageSha256, 1281)));
    await denied(approveCase(ownerA, 'uid-owner-a', 'demo_a', sharedCase({ id: 'c_hash' }), image(1000, 'f'.repeat(64))));
    await denied(setDoc(doc(ownerA, `demos/demo_a/cases/${hp.SharedCase[0].id}/image/main`), image(10)));
  });

  it('refuses a case without its audit entry and never lets the approved payload change', async () => {
    await denied(setDoc(doc(ownerA, 'demos/demo_a/cases/c_noaudit'), sharedCase({ id: 'c_noaudit' })));
    const caseRef = doc(ownerA, `demos/demo_a/cases/${hp.SharedCase[0].id}`);
    await denied(updateDoc(caseRef, { 'payload.card.symptom': 'changed after approval' }));
    await updateDoc(caseRef, { claimId: null });
    await denied(deleteDoc(caseRef));
    await denied(updateDoc(doc(ownerA, `demos/demo_a/auditEvents/${hp.SharedCase[0].id}__approved`), { summary: 'rewritten' }));
  });

  it('refuses an audit entry signed as someone else', async () => {
    await denied(setDoc(doc(ownerA, 'demos/demo_a/auditEvents/a_fake'), audit('a_fake', 'uid-owner-b', 'payload.approved', { kind: 'case', id: 'x' })));
    await denied(setDoc(doc(ownerA, 'demos/demo_a/auditEvents/a_role'), audit('a_role', 'uid-owner-a', 'payload.approved', { kind: 'case', id: 'x' }, ['net_admin', 'net_knowledge'])));
  });
});

describe('second device and other technicians', () => {
  it('joins the sandbox with a valid code, with exactly the roles of the code', async () => {
    await setDoc(doc(ownerA, 'demos/demo_a/joinCodes/K7Q2M9X4TZ'), { roleIds: ['tech_owner'], technicianId: 'tech_01', expiresAt: inMs(600_000), createdBy: 'uid-owner-a' });
    await setDoc(doc(ownerA, 'demos/demo_a/joinCodes/T3CH02CODE'), { roleIds: ['technician'], technicianId: 'tech_03', expiresAt: inMs(600_000), createdBy: 'uid-owner-a' });
    const ref = doc(phone, 'demos/demo_a/memberships/uid-phone-a');
    await denied(setDoc(ref, { ...membership('uid-phone-a', ['tech_owner'], 'tech_01', 'K7Q2M9X4TZ'), permissions: permissionsFor(['tech_owner', 'net_admin']) }));
    await denied(setDoc(ref, membership('uid-phone-a', ['net_admin'], 'tech_01', 'K7Q2M9X4TZ')));
    await denied(setDoc(ref, membership('uid-phone-a', ['tech_owner'], 'tech_03', 'K7Q2M9X4TZ')));
    await denied(setDoc(ref, membership('uid-phone-a', ['tech_owner'], 'tech_01', 'NOSUCHCODE')));
    await setDoc(ref, membership('uid-phone-a', ['tech_owner'], 'tech_01', 'K7Q2M9X4TZ'));
    await setDoc(doc(tech2, 'demos/demo_a/memberships/uid-tech2-a'), membership('uid-tech2-a', ['technician'], 'tech_03', 'T3CH02CODE'));
    expect((await getDoc(doc(phone, `demos/demo_a/cases/${hp.SharedCase[0].id}`))).exists()).toBe(true);
  });

  it('keeps another technician out of a foreign case and away from network data', async () => {
    const caseId = hp.SharedCase[0].id as string;
    await denied(getDoc(doc(tech2, `demos/demo_a/cases/${caseId}`)));
    await denied(getDoc(doc(tech2, `demos/demo_a/cases/${caseId}/image/main`)));
    await denied(setDoc(doc(tech2, `demos/demo_a/cases/${caseId}/messages/m1`), { ...net.Message[0], id: 'm1', caseId, from: { role: 'technician', id: 'tech_03' } }));
    await denied(approveCase(tech2, 'uid-tech2-a', 'demo_a', sharedCase({ id: 'c_foreign' }), image(10)));
    await denied(getDocs(collection(tech2, 'demos/demo_a/auditEvents')));
    await denied(getDocs(collection(tech2, 'demos/demo_a/memberships')));
    await denied(getDocs(collection(tech2, 'demos/demo_a/cases')));
    const own = await getDocs(query(collection(tech2, 'demos/demo_a/cases'), where('technicianId', '==', 'tech_03')));
    expect(own.size).toBe(0);
  });

  it('lets a technician read the visit, work order, device and packs shown on Check, but not another technician', async () => {
    const own = ['visits/' + hp.Visit[0].id, 'workOrders/' + hp.WorkOrder[0].id, 'devices/' + hp.Device[0].id];
    for (const path of own) expect((await getDoc(doc(phone, `demos/demo_a/${path}`))).exists()).toBe(true);
    expect((await getDocs(collection(phone, 'demos/demo_a/devicePacks'))).size).toBeGreaterThan(0);
    await denied(getDoc(doc(tech2, `demos/demo_a/visits/${hp.Visit[0].id}`)));
    await denied(getDoc(doc(tech2, `demos/demo_a/workOrders/${hp.WorkOrder[0].id}`)));
  });

  it('does not let a technician mint a code for more than their own role', async () => {
    const code = { technicianId: 'tech_03', expiresAt: inMs(600_000), createdBy: 'uid-tech2-a' };
    await denied(setDoc(doc(tech2, 'demos/demo_a/joinCodes/ESCALATE01'), { ...code, roleIds: ['net_admin'] }));
    await denied(setDoc(doc(tech2, 'demos/demo_a/joinCodes/OTHERTECH1'), { ...code, technicianId: 'tech_01', roleIds: ['technician'] }));
    await denied(setDoc(doc(tech2, 'demos/demo_a/joinCodes/LONGLIVED1'), { ...code, roleIds: ['technician'], expiresAt: inMs(3_600_000) }));
    await setDoc(doc(tech2, 'demos/demo_a/joinCodes/MYPHONE001'), { ...code, roleIds: ['technician'] });
  });

  it('decides a warranty claim only through the claim machine with an audit entry', async () => {
    const claimId = ip.WarrantyClaim[0].id as string;
    const claim = { ...ip.WarrantyClaim[0], technicianId: 'tech_03', status: 'draft', decision: null, history: [] };
    const ref = (db: Firestore) => doc(db, `demos/demo_a/claims/${claimId}`);
    await setDoc(ref(tech2), claim);
    await updateDoc(ref(tech2), { status: 'submitted' });
    await denied(updateDoc(ref(tech2), { status: 'accepted' }));
    const decision = (ip.WarrantyClaim[0] as { decision: object }).decision;
    await denied(updateDoc(ref(ownerA), { status: 'unjustified', decision }));
    const b = writeBatch(ownerA);
    b.update(ref(ownerA), { status: 'unjustified', decision });
    b.set(doc(ownerA, `demos/demo_a/auditEvents/${claimId}__decided`), audit(`${claimId}__decided`, 'uid-owner-a', 'claim.decided', { kind: 'claim', id: claimId }));
    await b.commit();
  });
});

describe('expired session', () => {
  it('refuses reads and writes once the demo expires, but still shows the demo itself', async () => {
    const db = client('uid-owner-c');
    await seed(db, 'uid-owner-c', 'demo_c', 2_000);
    await sleep(2_500);
    expect((await getDoc(doc(db, 'demos/demo_c'))).exists()).toBe(true);
    await denied(getDoc(doc(db, 'demos/demo_c/technicians/tech_01')));
    await denied(approveCase(db, 'uid-owner-c', 'demo_c'));
    await denied(setDoc(doc(db, 'demos/demo_c/joinCodes/LATECODE01'), { roleIds: ['technician'], technicianId: 'tech_01', expiresAt: inMs(60_000), createdBy: 'uid-owner-c' }));
  });
});

const inspection = (ownerUid: string) => ({
  ownerUid,
  version: '1',
  card: { equipment: 'HX-200 heat pump', serialNumber: 'HX200-0001', symptom: 'Grinding noise', workDone: null, nextStep: null, severity: 'MEDIUM' },
  imageSha256: 'a'.repeat(64),
  approvedAt: '2026-11-27T12:00:00.000Z',
  privacyCheck: 'technician_confirmed',
});

describe('inspections', () => {
  it('lets the owner read and update their inspection', async () => {
    expect((await getDoc(doc(ownerA, 'inspections/i1'))).data()?.ownerUid).toBe('uid-owner-a');
    await updateDoc(doc(ownerA, 'inspections/i1'), { verdict: { status: 'COVERED' } });
  });

  it('denies writing a document owned by someone else', async () => {
    await denied(setDoc(doc(ownerB, 'inspections/i2'), inspection('uid-owner-a')));
    await denied(updateDoc(doc(ownerB, 'inspections/i1'), { version: '2' }));
    await denied(deleteDoc(doc(ownerB, 'inspections/i1')));
  });

  it('denies reading another user’s inspection and any unauthenticated access', async () => {
    await denied(getDoc(doc(ownerB, 'inspections/i1')));
    await denied(getDoc(doc(anonymous, 'inspections/i1')));
    await denied(setDoc(doc(anonymous, 'inspections/i3'), inspection('uid-owner-a')));
  });

  it('denies fields outside the allowed list, such as a raw photo', async () => {
    await denied(setDoc(doc(ownerA, 'inspections/i4'), { ...inspection('uid-owner-a'), rawImage: 'data:image/jpeg;base64,AAAA' }));
    await denied(updateDoc(doc(ownerA, 'inspections/i1'), { note: 'free text' }));
    await denied(setDoc(doc(ownerA, 'inspections/i5'), { ...inspection('uid-owner-a'), privacyCheck: 'skipped' }));
  });

  it('denies handing an inspection over to another owner', async () => {
    await denied(updateDoc(doc(ownerA, 'inspections/i1'), { ownerUid: 'uid-owner-b' }));
  });
});

describe('parts', () => {
  it('is readable when signed in and never writable from the client', async () => {
    await getDoc(doc(ownerA, 'parts/HX-CMP-01'));
    await denied(getDoc(doc(anonymous, 'parts/HX-CMP-01')));
    await denied(setDoc(doc(ownerA, 'parts/HX-CMP-01'), { name: 'Compressor' }));
  });
});

describe('network dispatch', () => {
  it('keeps network planning inside the sandbox and the technician schedule inside its assignment', async () => {
    const demo = 'demo_dispatch';
    const foreign = 'demo_dispatch_other';
    await seed(ownerA, 'uid-owner-a', demo);
    await seed(ownerB, 'uid-owner-b', foreign);
    const coordinator = client('uid-dispatch-coordinator');
    const technician = client('uid-dispatch-technician');
    const root = (db: Firestore) => doc(db, 'demos', demo);
    const site = 'net_aurel';
    const members = [
      { db: coordinator, uid: 'uid-dispatch-coordinator', role: 'net_coordinator', technicianId: null },
      { db: technician, uid: 'uid-dispatch-technician', role: 'technician', technicianId: 'tech_01' },
    ] as const;
    for (const member of members) {
      const code = member.role.toUpperCase();
      await setDoc(doc(root(ownerA), 'joinCodes', code), {
        roleIds: [member.role], technicianId: member.technicianId, expiresAt: inMs(300_000), createdBy: 'uid-owner-a',
      });
      await setDoc(doc(root(member.db), 'memberships', member.uid), membership(member.uid, [member.role], member.technicianId, code));
    }

    const order = { ...hp.WorkOrder[0], id: 'dispatch_order', status: 'open', assignedTechnicianId: null, visitIds: [] };
    const visit = { ...hp.Visit[0], id: 'dispatch_visit', workOrderId: order.id, technicianId: 'tech_03', status: 'planned' };
    await setDoc(doc(root(coordinator), 'workOrders', order.id), order);
    await setDoc(doc(root(coordinator), 'visits', visit.id), visit);
    await updateDoc(doc(root(coordinator), 'workOrders', order.id), {
      status: 'scheduled', assignedTechnicianId: visit.technicianId, visitIds: [visit.id],
    });
    for (const [name, expected] of [['workOrders', order.id], ['devices', hp.Device[0].id], ['technicians', 'tech_03']] as const) {
      const rows = await getDocs(query(collection(root(coordinator), name), where('networkId', '==', site)));
      expect(rows.docs.map(d => d.id)).toContain(expected);
    }
    expect((await getDocs(collection(root(coordinator), 'visits'))).docs.map(d => d.id)).toContain(visit.id);
    const own = await getDocs(query(collection(root(technician), 'visits'), where('technicianId', '==', 'tech_01')));
    expect(own.docs.map(d => d.id)).toContain(hp.Visit[0].id);
    expect(own.docs.every(d => d.data().technicianId === 'tech_01')).toBe(true);
    expect((await getDoc(doc(root(technician), 'technicians', 'tech_03'))).exists()).toBe(true);
    await denied(getDocs(collection(root(technician), 'visits')));
    await denied(getDoc(doc(root(technician), 'visits', visit.id)));
    await denied(getDoc(doc(root(technician), 'workOrders', order.id)));
    await denied(updateDoc(doc(root(technician), 'workOrders', order.id), { assignedTechnicianId: 'tech_01' }));
    await denied(setDoc(doc(root(technician), 'visits', 'another_visit'), { ...visit, id: 'another_visit' }));
    for (const [name, id] of [['workOrders', order.id], ['visits', visit.id], ['technicians', 'tech_03'], ['devices', String(hp.Device[0].id)]]) {
      await denied(getDoc(doc(root(ownerB), name, id)));
      await denied(getDocs(collection(root(ownerB), name)));
    }
    await denied(setDoc(doc(root(ownerB), 'workOrders', order.id), order));
    await denied(setDoc(doc(root(ownerB), 'visits', visit.id), visit));
  });
});
