import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, connectFirestoreEmulator, doc, getFirestore, setDoc, terminate, writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, type PartStock, type RoleId, type WarrantyClaim } from '../../src/domain';
import { expandAccess } from '../../src/domain/access/roles';
import { createFirestoreRepository, type ConnectionStatus, type FirestoreRepository } from '../../src/data/firestore/repository';
import { catalogCodes } from '../../src/screens/tech/messages/inbox';
import { watchKeptPartStock } from '../../src/screens/network/claim/claim';

// The technician inbox and the network claim screen run their reads as the default roles that use them.
// The in-memory repository never applies the Firestore rules, so a filter or permission check the rules
// require is only proven here, against the emulator.
const PROJECT_ID = 'carnet-c6be0';
const DEMO = 'demo_screen_reads';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const apps: FirebaseApp[] = [];
const repos: FirestoreRepository[] = [];

function client(uid: string): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `screen-reads-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const ip = example('case-3-industrial-pump-stop');
const hp = example('case-1-heat-pump-fix-on-site');
const [device, pack, sharedCase, technician, stopRule] = [ip.Device[0], ip.DevicePack[0], ip.SharedCase[0], ip.Technician[0], ip.StopRule[0]];
const approvedAction = hp.FieldAction[0];
const claim = { ...(ip.WarrantyClaim[0] as unknown as WarrantyClaim), status: 'draft', decision: null } as WarrantyClaim;

// The owner holds the network and tech_03's technician side, because the rules let only the case's own
// technician create its case and claim.
const OWNER = 'uid-sr-owner';
const OWNER_ROLES: RoleId[] = ['net_admin', 'tech_owner'];
const MEMBERS: [RoleId, string | null][] = [['technician', 'tech_03'], ['net_warranty', null]];
const uidOf = (r: RoleId) => `uid-sr-${r}`;
const inMs = (ms: number) => Timestamp.fromMillis(Date.now() + ms);
const at = (db: Firestore, path: string) => doc(db, `demos/${DEMO}/${path}`);
const dbOf = new Map<string, Firestore>();

function membership(uid: string, roleIds: RoleId[], technicianId: string | null, companyId: string | null, joinCode: string | null) {
  return { ...net.Membership[0], uid, ...expandAccess(roleIds), technicianId, companyId, grantedBy: null, joinCode };
}

const warehouseLine: PartStock = {
  id: 'stock_wh_main_imp850', networkId: 'net_tavmelby', location: 'warehouse', ownerId: 'wh_main', partNumber: 'HX-IMP-850',
  name: 'Impeller HX-850', qty: 3, priceEur: 410, fits: ['HX-850'], updatedAt: '2026-11-28T08:00:00Z',
} as PartStock;

/** A repository of its own, so a listener error of one check never shows up in another. */
function repoFor(uid: string): { repo: FirestoreRepository; errors: () => (string | null)[] } {
  const repo = createFirestoreRepository(dbOf.get(uid)!, DEMO, uid);
  repos.push(repo);
  const states: ConnectionStatus[] = [];
  repo.watchStatus((s) => states.push(s));
  return { repo, errors: () => states.map((s) => s.error).filter(Boolean) };
}

/** Lets late snapshots and listener errors arrive before a check that nothing failed. */
const settle = () => new Promise((r) => setTimeout(r, 750));

beforeAll(async () => {
  const owner = client(OWNER);
  dbOf.set(OWNER, owner);
  const b = writeBatch(owner);
  b.set(doc(owner, `demos/${DEMO}`), { ...net.Demo[0], id: DEMO, ownerUid: OWNER, expiresAt: inMs(3_600_000) });
  b.set(at(owner, `memberships/${OWNER}`), membership(OWNER, OWNER_ROLES, 'tech_03', 'co_tech_03', null));
  for (const role of DEFAULT_ROLES) b.set(at(owner, `roles/${role.id}`), role);
  b.set(at(owner, 'networks/net_tavmelby'), net.Network[0]);
  b.set(at(owner, 'companies/co_tech_03'), { ...net.Company[0], id: 'co_tech_03', name: 'CM Pump Works', ownerTechnicianId: 'tech_03' });
  b.set(at(owner, 'technicians/tech_03'), technician);
  b.set(at(owner, `devicePacks/${pack.id}`), pack);
  b.set(at(owner, `devices/${device.id}`), device);
  b.set(at(owner, `stopRules/${stopRule.id}`), stopRule);
  // A draft next to the approved action: an unfiltered field action query would include it and be refused.
  b.set(at(owner, `fieldActions/${approvedAction.id}`), approvedAction);
  b.set(at(owner, `auditEvents/${approvedAction.id}__approved`), {
    id: `${approvedAction.id}__approved`, networkId: 'net_tavmelby', action: 'fieldaction.approved', at: '2026-11-28T10:00:00Z',
    actor: { uid: OWNER, roleIds: OWNER_ROLES, technicianId: 'tech_03' },
    target: { kind: 'fieldAction', id: approvedAction.id }, summary: 'Engineer approved the action.', before: null, after: 'approved',
  });
  b.set(at(owner, 'fieldActions/fa_aw9_draft'), { ...approvedAction, id: 'fa_aw9_draft', status: 'ai_draft', approvedBy: null, displayCode: 'FA-999' });
  b.set(at(owner, `cases/${sharedCase.id}`), sharedCase);
  b.set(at(owner, `auditEvents/${sharedCase.id}__approved`), {
    ...ip.AuditEvent[0], id: `${sharedCase.id}__approved`, action: 'payload.approved', target: { kind: 'case', id: sharedCase.id },
    actor: { uid: OWNER, roleIds: OWNER_ROLES, technicianId: 'tech_03' }, before: null, after: 'approved',
  });
  b.set(at(owner, `claims/${claim.id}`), claim);
  b.set(at(owner, `partStock/${warehouseLine.id}`), warehouseLine);
  for (const [r, technicianId] of MEMBERS) {
    b.set(at(owner, `joinCodes/CODE_SR_${r}`), { roleIds: [r], technicianId, expiresAt: inMs(600_000), createdBy: OWNER });
  }
  await b.commit();

  for (const [r, technicianId] of MEMBERS) {
    const db = client(uidOf(r));
    dbOf.set(uidOf(r), db);
    const companyId = technicianId ? 'co_tech_03' : null;
    await setDoc(at(db, `memberships/${uidOf(r)}`), membership(uidOf(r), [r], technicianId, companyId, `CODE_SR_${r}`));
  }
});

afterAll(async () => {
  repos.forEach((r) => r.close());
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('technician inbox in Firestore rules', () => {
  it('maps the approved field action and the stop rule to their codes for a plain technician', async () => {
    const { repo, errors } = repoFor(uidOf('technician'));
    let codes: ReadonlyMap<string, string> = new Map();
    const stop = catalogCodes(repo).subscribe((value) => { codes = value; });
    await vi.waitFor(() => expect(codes.size).toBe(2));
    await settle();
    stop();
    expect(Object.fromEntries(codes)).toEqual({ [approvedAction.id as string]: 'FA-104', [stopRule.id as string]: 'SR-04' });
    expect(errors()).toEqual([]);
  });

  // Control: the inbox query before the fix listed every field action and was refused.
  it('denies a plain technician the unfiltered field action query', async () => {
    const { repo, errors } = repoFor(uidOf('technician'));
    const stop = repo.subscribe('fieldActions', {}, () => {});
    await vi.waitFor(() => expect(errors()).toContain('permission-denied'));
    stop();
  });
});

describe('network claim screen in Firestore rules', () => {
  it('opens the claim for the default warranty officer, without querying part stock', async () => {
    const { repo, errors } = repoFor(uidOf('net_warranty'));
    expect(expandAccess(['net_warranty']).permissions).not.toContain('parts.read');
    let shared: unknown = undefined;
    let opened: WarrantyClaim | null = null;
    const offCase = repo.subscribeDoc('cases', sharedCase.id as string, (d) => { shared = d; });
    const offClaim = repo.subscribeDoc('claims', claim.id, (d) => { opened = d; });
    const stocks: (PartStock | null)[] = [];
    const offStock = watchKeptPartStock(repo, claim, false, (s) => stocks.push(s));
    await vi.waitFor(() => expect(opened).not.toBeNull());
    await vi.waitFor(() => expect(shared).toMatchObject({ claimId: claim.id }));
    expect(await repo.get('devices', device.id as string)).toMatchObject({ packId: pack.id });
    expect(await repo.get('devicePacks', pack.id as string)).toMatchObject({ id: pack.id });
    await settle();
    offCase(); offClaim(); offStock();
    expect(opened!.failedPartKept).toEqual({ partNumber: 'HX-IMP-850', keptAt: 'site' });
    expect(stocks).toEqual([]);
    expect(errors()).toEqual([]);
  });

  // Control: the screen before the fix opened the part stock listener for every role.
  it('denies the warranty officer the part stock query that skips the parts.read check', async () => {
    const { repo, errors } = repoFor(uidOf('net_warranty'));
    const stop = watchKeptPartStock(repo, claim, true, () => {});
    await vi.waitFor(() => expect(errors()).toContain('permission-denied'));
    stop();
  });

  it('shows the warehouse line of the kept part to a role with parts.read', async () => {
    const { repo, errors } = repoFor(OWNER);
    let stock: PartStock | null = null;
    const stop = watchKeptPartStock(repo, claim, true, (s) => { stock = s; });
    await vi.waitFor(() => expect(stock).toMatchObject({ partNumber: 'HX-IMP-850', qty: 3 }));
    stop();
    expect(errors()).toEqual([]);
  });
});
