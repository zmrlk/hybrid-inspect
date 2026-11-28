import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { Timestamp, connectFirestoreEmulator, doc, getFirestore, setDoc, terminate, writeBatch, type Firestore } from 'firebase/firestore';
import { DEFAULT_ROLES, permissionsFor, type RoleId, type WarrantyClaim } from '../../src/domain';
import { createFirestoreRepository, type FirestoreRepository } from '../../src/data/firestore/repository';
import { newDemoId } from '../../src/data/demo-session/join';
import { applyAction, type Officer } from '../../src/screens/network/claim/claim';

const PROJECT_ID = 'carnet-c6be0';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
// The sandbox owner holds the network and the technician side on one membership, as on the demo's network device.
const UID = 'uid-claim-owner';
const ROLES: RoleId[] = ['net_admin', 'tech_owner'];
let app: FirebaseApp;
let db: Firestore;
let repo: FirestoreRepository;
let demoId: string;

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const stop = example('case-3-industrial-pump-stop');
const heatPump = example('case-1-heat-pump-fix-on-site');
const template = stop.WarrantyClaim[0] as unknown as WarrantyClaim;

const officer = (technicianId: string | null): Officer => ({
  uid: UID, role: 'net_admin', roleIds: ['net_admin'], networkId: 'net_tavmelby', permissions: permissionsFor(ROLES), technicianId,
});
const unjustified = { kind: 'decide', status: 'unjustified', reason: 'Dry running exclusion (p. 3).', pdfPage: 3, quote: 'Scorch marks.' } as const;

/** A claim the owner's technician side filed and submitted, so it waits for the network's decision. */
async function submittedClaim(id: string): Promise<string> {
  const draft: WarrantyClaim = { ...structuredClone(template), id, technicianId: 'tech_01', status: 'draft', decision: null };
  const ref = doc(db, `demos/${demoId}/claims/${id}`);
  await setDoc(ref, draft);
  await setDoc(ref, { ...draft, status: 'submitted' });
  return id;
}

beforeAll(async () => {
  app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, 'claim-decision');
  db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: UID, user_id: UID } });
  demoId = newDemoId();
  const b = writeBatch(db);
  b.set(doc(db, `demos/${demoId}`), { ...net.Demo[0], id: demoId, ownerUid: UID, expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
  b.set(doc(db, `demos/${demoId}/memberships/${UID}`), {
    ...net.Membership[0], uid: UID, roleIds: ROLES, permissions: permissionsFor(ROLES), sides: ['network', 'technician'],
    technicianId: 'tech_01', companyId: 'co_tech_01', grantedBy: UID, joinCode: null,
  });
  for (const role of DEFAULT_ROLES) b.set(doc(db, `demos/${demoId}/roles/${role.id}`), role);
  b.set(doc(db, `demos/${demoId}/networks/net_tavmelby`), net.Network[0]);
  b.set(doc(db, `demos/${demoId}/companies/co_tech_01`), net.Company[0]);
  b.set(doc(db, `demos/${demoId}/technicians/tech_01`), { ...heatPump.Technician[0], uids: [UID] });
  await b.commit();
  repo = createFirestoreRepository(db, demoId, UID);
});

afterAll(async () => {
  repo?.close();
  await terminate(db);
  await deleteApp(app);
});

it('the sandbox owner decides a claim and the audit passes the rules', async () => {
  const id = await submittedClaim('claim_owner_decides');
  await applyAction(repo, id, officer('tech_01'), unjustified);
  expect(await repo.get('claims', id)).toMatchObject({ status: 'unjustified', decision: { status: 'unjustified', decidedBy: UID } });
});

it('refuses the decision when the audit names another technician than the writer', async () => {
  const id = await submittedClaim('claim_wrong_actor');
  await expect(applyAction(repo, id, officer(null), unjustified)).rejects.toMatchObject({ code: 'permission-denied' });
  expect(await repo.get('claims', id)).toMatchObject({ status: 'submitted', decision: null });
});
