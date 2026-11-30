import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, terminate, updateDoc, writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, type RoleId } from '../../src/domain';
import { expandAccess } from '../../src/domain/access/roles';
import { createFirestoreRepository, type FirestoreRepository } from '../../src/data/firestore/repository';
import { draftClaim, openVisit, vanLine } from '../unit/data/repositoryScenario';

// A technician-only member (role `technician`, acting as tech_01) closes visits against the emulator.
// The sandbox and uids are unique to this file.
const PROJECT_ID = 'carnet-c6be0';
const DEMO = 'demo_close_visit';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const OWNER = 'uid-cv-owner';
const TECH = 'uid-cv-tech';
const apps: FirebaseApp[] = [];
const repos: FirestoreRepository[] = [];

function client(uid: string): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `close-visit-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}

async function denied(op: Promise<unknown>): Promise<void> {
  await expect(op).rejects.toMatchObject({ code: 'permission-denied' });
}

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');

const membership = (uid: string, roleIds: RoleId[], joinCode: string | null) => ({
  ...net.Membership[0], uid, ...expandAccess(roleIds), technicianId: 'tech_01', companyId: 'co_tech_01', grantedBy: null, joinCode,
});

let owner: Firestore;
let tech: Firestore;
const at = (db: Firestore, path: string) => doc(db, `demos/${DEMO}/${path}`);

/** The visit and van line as one close writes them, so a single field can be bent per test. */
function closeBatch(db: Firestore, visitId: string, stockId: string, { qtyBefore = 3, used = 1, newQty = qtyBefore - used, lastVisitId = visitId, location = 'van' }:
  { qtyBefore?: number; used?: number; newQty?: number; lastVisitId?: string; location?: string } = {}) {
  const b = writeBatch(db);
  b.set(at(db, `visits/${visitId}`), {
    ...openVisit(visitId), status: 'completed', completedAt: '2026-11-28T09:00:00Z', outcome: 'fixed',
    partsUsed: [{ partNumber: `HX-${stockId}`, qty: used, from: location }],
  });
  b.update(at(db, `partStock/${stockId}`), { qty: newQty, updatedAt: '2026-11-28T09:00:00Z', lastVisitId });
  return b.commit();
}

beforeAll(async () => {
  owner = client(OWNER);
  const b = writeBatch(owner);
  b.set(doc(owner, `demos/${DEMO}`), { ...net.Demo[0], id: DEMO, ownerUid: OWNER, expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
  b.set(at(owner, `memberships/${OWNER}`), membership(OWNER, ['net_admin', 'tech_owner'], null));
  for (const role of DEFAULT_ROLES) b.set(at(owner, `roles/${role.id}`), role);
  b.set(at(owner, 'networks/net_aurel'), net.Network[0]);
  b.set(at(owner, 'companies/co_tech_01'), net.Company[0]);
  for (const t of hp.Technician) b.set(at(owner, `technicians/${t.id}`), t);
  b.set(at(owner, `workOrders/${hp.WorkOrder[0].id}`), hp.WorkOrder[0]);
  for (const v of ['v_ok', 'v_open', 'v_over', 'v_wh', 'v_other', 'v_repo']) b.set(at(owner, `visits/${v}`), openVisit(v));
  for (const s of ['s_ok', 's_open', 's_over', 's_repo']) b.set(at(owner, `partStock/${s}`), vanLine(s, 3));
  b.set(at(owner, 'partStock/s_wh'), { ...vanLine('s_wh', 3), location: 'warehouse', ownerId: 'wh_main' });
  b.set(at(owner, 'partStock/s_other'), { ...vanLine('s_other', 3), ownerId: 'tech_03' });
  b.set(at(owner, 'joinCodes/CODE_CLOSE_VISIT'), { roleIds: ['technician'], technicianId: 'tech_01', expiresAt: Timestamp.fromMillis(Date.now() + 600_000), createdBy: OWNER });
  await b.commit();
  tech = client(TECH);
  await setDoc(at(tech, `memberships/${TECH}`), membership(TECH, ['technician'], 'CODE_CLOSE_VISIT'));
});

afterAll(async () => {
  repos.forEach((r) => r.close());
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('visit close: technician van stock', () => {
  it('takes the used parts off the own van together with the visit close, and only once', async () => {
    await closeBatch(tech, 'v_ok', 's_ok');
    expect((await getDoc(at(owner, 'partStock/s_ok'))).data()?.qty).toBe(2);
    await denied(closeBatch(tech, 'v_ok', 's_ok', { qtyBefore: 2 }));
    expect((await getDoc(at(owner, 'partStock/s_ok'))).data()?.qty).toBe(2);
  });

  it('refuses a van decrease without closing that visit, or larger than the visit says', async () => {
    await denied(updateDoc(at(tech, 'partStock/s_open'), { qty: 2, updatedAt: '2026-11-28T09:00:00Z', lastVisitId: 'v_open' }));
    await denied(updateDoc(at(tech, 'partStock/s_open'), { qty: 2, updatedAt: '2026-11-28T09:00:00Z' }));
    await denied(closeBatch(tech, 'v_over', 's_over', { used: 1, newQty: 0 }));
    await denied(closeBatch(tech, 'v_over', 's_over', { used: 4, newQty: -1 }));
  });

  it('refuses the network warehouse and another technician van', async () => {
    await denied(closeBatch(tech, 'v_wh', 's_wh', { location: 'warehouse' }));
    await denied(closeBatch(tech, 'v_other', 's_other'));
    await denied(setDoc(at(tech, 'partStock/s_wh'), { ...vanLine('s_wh', 3), location: 'warehouse', ownerId: 'wh_main', qty: 9 }));
  });

  it('refuses reopening a completed visit', async () => {
    await denied(updateDoc(at(tech, 'visits/v_ok'), { status: 'on_site', completedAt: null, outcome: null }));
  });

  it('accepts the repository close of a technician-only member, with a claim draft, and a retry writes nothing', async () => {
    const repo = createFirestoreRepository(tech, DEMO, TECH);
    repos.push(repo);
    const req = {
      visitId: 'v_repo', outcome: 'parts_needed' as const, partsUsed: [{ partNumber: 'HX-s_repo', qty: 2, from: 'van' as const }],
      workOrderUpdate: { status: 'second_visit_needed' as const }, claimDraft: draftClaim('claim_cv_repo'),
    };
    expect(await repo.closeVisit(req)).toBe(true);
    expect((await getDoc(at(owner, 'partStock/s_repo'))).data()?.qty).toBe(1);
    expect((await getDoc(at(owner, 'claims/claim_cv_repo'))).data()?.status).toBe('draft');
    expect((await getDoc(at(owner, 'workOrders/wo_hp_0001'))).data()?.status).toBe('second_visit_needed');
    expect(await repo.closeVisit(req)).toBe(false);
    expect((await getDoc(at(owner, 'partStock/s_repo'))).data()?.qty).toBe(1);
  });
});

it('commits one visit when two dispatchers assign the same open order', async () => {
  const first = createFirestoreRepository(owner, DEMO, OWNER);
  const second = createFirestoreRepository(client(OWNER), DEMO, OWNER);
  repos.push(first, second);
  const template = (await first.get('workOrders', String(hp.WorkOrder[0].id)))!;
  const order = { ...template, id: 'wo_concurrent', status: 'open' as const, assignedTechnicianId: null, visitIds: [] };
  await first.put('workOrders', order);
  const attempts = [first, second].map((repo, index) => repo.scheduleVisit(order, {
    ...openVisit('v_concurrent_' + index), status: 'planned', workOrderId: order.id, sequence: 1, technicianId: 'tech_0' + (index + 1),
  }, false));
  const results = await Promise.allSettled(attempts);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const visits = await first.list('visits', { workOrderId: order.id });
  expect(visits).toHaveLength(1);
  expect(await first.get('workOrders', order.id)).toMatchObject({ assignedTechnicianId: visits[0].technicianId, visitIds: [visits[0].id] });
});
