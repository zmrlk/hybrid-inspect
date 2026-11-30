import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, connectFirestoreEmulator, disableNetwork, doc, enableNetwork, getFirestore, setDoc, terminate, writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, permissionsFor, type AuditEvent, type RoleId, type SharedCase } from '../../src/domain';
import { createFirestoreRepository, type ConnectionStatus, type FirestoreRepository } from '../../src/data/firestore/repository';
import { newDemoId } from '../../src/data/demo-session/join';

const PROJECT_ID = 'carnet-c6be0';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const UID = 'uid-decision-tech';
let app: FirebaseApp;
let db: Firestore;
let repo: FirestoreRepository;
let sandboxId: string;

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');
const shared = { ...hp.SharedCase[0], decision: null } as unknown as SharedCase;

const membership = (roleIds: RoleId[]) => ({
  ...net.Membership[0], uid: UID, roleIds, permissions: permissionsFor(roleIds),
  sides: [...new Set(DEFAULT_ROLES.filter((r) => roleIds.includes(r.id)).map((r) => r.side))],
  technicianId: 'tech_01', companyId: 'co_tech_01', grantedBy: UID, joinCode: null,
});

beforeAll(async () => {
  app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, 'approve-decision');
  db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: UID, user_id: UID } });
  const demoId = newDemoId();
  sandboxId = demoId;
  const at = (path: string) => doc(db, `demos/${demoId}/${path}`);
  const b = writeBatch(db);
  b.set(doc(db, `demos/${demoId}`), { ...net.Demo[0], id: demoId, ownerUid: UID, expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
  b.set(at(`memberships/${UID}`), membership(['net_admin', 'tech_owner']));
  for (const role of DEFAULT_ROLES) b.set(at(`roles/${role.id}`), role);
  b.set(at('networks/net_aurel'), net.Network[0]);
  b.set(at('companies/co_tech_01'), net.Company[0]);
  for (const t of hp.Technician) b.set(at(`technicians/${t.id}`), t);
  b.set(at(`devices/${hp.Device[0].id}`), hp.Device[0]);
  b.set(at(`devicePacks/${hp.DevicePack[0].id}`), hp.DevicePack[0]);
  b.set(at(`docLibrary/${hp.DocLibraryEntry[0].id}`), hp.DocLibraryEntry[0]);
  b.set(at(`workOrders/${hp.WorkOrder[0].id}`), hp.WorkOrder[0]);
  b.set(at(`visits/${hp.Visit[0].id}`), hp.Visit[0]);
  // A draft next to the approved action: a technician's unfiltered query would include it and be refused.
  const approved = hp.FieldAction[0];
  b.set(at(`fieldActions/${approved.id}`), approved);
  b.set(at(`auditEvents/${approved.id}__approved`), {
    id: `${approved.id}__approved`, networkId: 'net_aurel', action: 'fieldaction.approved', at: '2026-11-28T10:00:00Z',
    actor: { uid: UID, roleIds: ['net_admin', 'tech_owner'], technicianId: 'tech_01' },
    target: { kind: 'fieldAction', id: approved.id }, summary: 'Engineer approved the action.', before: null, after: 'approved',
  });
  b.set(at('fieldActions/fa_aw9_draft'), { ...approved, id: 'fa_aw9_draft', status: 'ai_draft', approvedBy: null, displayCode: 'FA-999' });
  await b.commit();

  repo = createFirestoreRepository(db, demoId, UID);
  const audit = {
    id: `${shared.id}__approved`, networkId: 'net_aurel', action: 'payload.approved', at: shared.payload.approvedAt,
    actor: { uid: UID, roleIds: ['net_admin', 'tech_owner'], technicianId: 'tech_01' },
    target: { kind: 'case', id: shared.id }, summary: 'Technician approved the shared case.', before: null, after: 'approved',
  } as AuditEvent;
  expect(await repo.approveCase({ sharedCase: shared, audit, image: { jpeg: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 1280, height: 960, sha256: shared.payload.imageSha256 } })).toBe(true);
  // From here on the member holds only the technician role, as on a technician's phone.
  await setDoc(at(`memberships/${UID}`), membership(['technician']));
});

afterAll(async () => {
  repo?.close();
  await terminate(db);
  await deleteApp(app);
});

it('approves and reads its own case without a network work order or visit', async () => {
  const id = 'own_case';
  const record = { ...shared, id, deviceId: 'local_device_fixture', visitId: null, workOrderId: null, payload: { ...shared.payload, site: null } };
  const audit: AuditEvent = {
    id: id + '__approved', networkId: 'net_aurel', action: 'payload.approved', at: record.payload.approvedAt,
    actor: { uid: UID, roleIds: ['technician'], technicianId: record.technicianId },
    target: { kind: 'case', id }, summary: 'Approved shared case.', before: null, after: record.payload.version,
  };
  const image = { jpeg: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 1280, height: 960, sha256: record.payload.imageSha256 };
  expect(await repo.approveCase({ sharedCase: record, audit, image })).toBe(true);
  expect(await repo.get('cases', id)).toEqual(record);
});

it('a technician gets and stores the decision within the Firestore rules', async () => {
  // The app modules read the page address when they load; App Check needs a browser and is not part of this check.
  vi.stubGlobal('location', { hostname: 'emulator', search: '', hash: '' });
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY', '');
  const { requestDecision } = await import('../../src/screens/tech/approve/decision');
  const decision = await requestDecision(repo, shared, null, true);
  expect(decision).toMatchObject({ kind: 'fix_on_site', fieldActionId: hp.FieldAction[0].id, origin: 'demo_fixture' });
  expect((await repo.get('cases', shared.id))?.decision).toEqual(decision);
});

it('the gateway compares a device reading with the threshold the technician reads from Firestore', async () => {
  vi.stubGlobal('location', { hostname: 'emulator', search: '', hash: '' });
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_SITE_KEY', '');
  const { decisionInput } = await import('../../src/screens/tech/approve/decision');
  const { decideOnSite } = await import('../../src/ai/decision/decide');
  const input = await decisionInput(repo, shared, null, false);
  const [threshold] = input.actions[0].thresholds!;
  const answer = {
    kind: 'fix_on_site', fieldActionId: input.actions[0].id, summary: 'Clean the heat exchanger.', citations: [], missingEvidence: [],
    warranty: { status: 'NEEDS_REVIEW', reason: 'Not assessed.', docId: null, pdfPage: null, quote: null },
  };
  const response = { inferenceSource: 'in_cloud', functionCalls: () => undefined, text: () => JSON.stringify(answer) };
  const { decision } = await decideOnSite({ ...input, readings: [{ key: threshold.reading, value: 11.2, unit: threshold.unit }] }, {
    online: () => true, localModel: () => { throw new Error('unused'); },
    cloudModel: async () => ({ generateContent: async () => ({ response }) as never }),
  });
  expect(decision.summary).toContain(`${threshold.reading} reads 11.2 K; the manual requires below 8 K (p. ${threshold.source.pdfPage}).`);
  expect(decision.docAnswer.citations.map(c => c.quote)).toContain(threshold.source.quote);
});

it('the messages of a case approved on this device open without an error before the case reaches the server', async () => {
  const id = 'case_pending_' + Date.now().toString(36);
  // A fresh repository for the technician-only member; the one above was released by the role change.
  const tech = createFirestoreRepository(db, sandboxId, UID);
  const states: ConnectionStatus[] = [];
  tech.watchStatus((s) => states.push(s));
  // As on the phone: the approval is still a local write when the inbox sees the case and opens its messages.
  await disableNetwork(db);
  const b = writeBatch(db);
  const at = (path: string) => doc(db, `demos/${sandboxId}/${path}`);
  b.set(at(`cases/${id}`), { ...shared, id });
  b.set(at(`auditEvents/${id}__approved`), {
    id: `${id}__approved`, networkId: 'net_aurel', action: 'payload.approved', at: shared.payload.approvedAt,
    actor: { uid: UID, roleIds: ['technician'], technicianId: 'tech_01' },
    target: { kind: 'case', id }, summary: 'Technician approved the shared case.', before: null, after: 'approved',
  });
  const committed = b.commit();
  const delivered: number[] = [];
  const stop = tech.subscribe('messages', { caseId: id }, (rows) => delivered.push(rows.length));
  await enableNetwork(db);
  await committed;
  await vi.waitFor(() => expect(delivered.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 500));
  stop();
  tech.close();
  expect(states.filter((s) => s.error)).toEqual([]);
});
