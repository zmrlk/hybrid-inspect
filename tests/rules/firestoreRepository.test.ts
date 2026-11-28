import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, connectFirestoreEmulator, disableNetwork, doc, enableNetwork, getDoc, getFirestore, setDoc, terminate,
  writeBatch, type Firestore,
} from 'firebase/firestore';
import { DEFAULT_ROLES, permissionsFor, type AuditEvent, type CaseImage, type SharedCase } from '../../src/domain';
import {
  createFirestoreRepository, type ConnectionStatus, type FirestoreRepository,
} from '../../src/data/firestore/repository';
import { CASE_ID, message, repositoryScenario } from '../unit/data/repositoryScenario';

import { createAppContext } from '../../src/app/context.svelte';
import { firestoreSandbox } from '../../src/app/firestoreSandbox';
import { newDemoId } from '../../src/data/demo-session/join';
import { expandAccess } from '../../src/domain/access/roles';

const PROJECT_ID = 'carnet-c6be0';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const UID = 'uid-repo-owner';
const apps: FirebaseApp[] = [];
const repos: FirestoreRepository[] = [];

function client(uid = UID): Firestore {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `repo-client-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');
const sharedCase = hp.SharedCase[0] as unknown as SharedCase;

const approvalAudit: AuditEvent = {
  id: `${CASE_ID}__approved`, networkId: 'net_tavmelby', action: 'payload.approved',
  actor: { uid: UID, roleIds: ['net_admin', 'tech_owner'], technicianId: 'tech_01' },
  target: { kind: 'case', id: CASE_ID }, at: '2026-11-28T10:00:00Z', summary: 'Technician approved the shared case.',
  before: null, after: 'approved',
} as AuditEvent;
const caseImage: CaseImage = {
  jpeg: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), width: 1280, height: 960,
  sha256: sharedCase.payload.imageSha256,
};

/** A sandbox owned by `UID` with the reference data of the heat pump case, created in one batch as the app does. */
async function sandbox(db: Firestore): Promise<string> {
  const demoId = newDemoId();
  const b = writeBatch(db);
  const at = (path: string) => doc(db, `demos/${demoId}/${path}`);
  b.set(doc(db, `demos/${demoId}`), { ...net.Demo[0], id: demoId, ownerUid: UID, expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
  b.set(at(`memberships/${UID}`), { ...net.Membership[0], uid: UID, permissions: permissionsFor(['net_admin', 'tech_owner']) });
  for (const role of DEFAULT_ROLES) b.set(at(`roles/${role.id}`), role);
  b.set(at('networks/net_tavmelby'), net.Network[0]);
  b.set(at('companies/co_tech_01'), net.Company[0]);
  for (const t of hp.Technician) b.set(at(`technicians/${t.id}`), t);
  b.set(at(`devices/${hp.Device[0].id}`), hp.Device[0]);
  b.set(at(`workOrders/${hp.WorkOrder[0].id}`), hp.WorkOrder[0]);
  b.set(at(`visits/${hp.Visit[0].id}`), hp.Visit[0]);
  await b.commit();
  return demoId;
}

async function openTabs() {
  const [a, b] = [client(), client()];
  const demoId = await sandbox(a);
  const technician = createFirestoreRepository(a, demoId, UID);
  const network = createFirestoreRepository(b, demoId, UID);
  repos.push(technician, network);
  expect(await technician.approveCase({ sharedCase, audit: approvalAudit, image: caseImage })).toBe(true);
  return { technician, network, db: a, demoId };
}

afterAll(async () => {
  repos.forEach((r) => r.close());
  await Promise.all(apps.map(async (app) => { await terminate(getFirestore(app)); await deleteApp(app); }));
});

describe('repository scenario: Firestore emulator', () => {
  repositoryScenario(openTabs);
});

describe('Firestore repository', () => {
  it('approving the same case again writes nothing and keeps one audit entry', async () => {
    const { technician, network, db, demoId } = await openTabs();
    expect(await technician.approveCase({ sharedCase, audit: approvalAudit, image: caseImage })).toBe(false);
    expect(await network.list('cases', { technicianId: 'tech_01' })).toHaveLength(1);
    expect((await getDoc(doc(db, `demos/${demoId}/auditEvents/${CASE_ID}__approved`))).exists()).toBe(true);
  });

  it('lists carry only the shared case; the masked image comes from the case details', async () => {
    const { network } = await openTabs();
    const [listed] = await network.list('cases', { technicianId: 'tech_01' });
    expect(Object.keys(listed).sort()).toEqual(Object.keys(sharedCase).sort());
    const image = await network.getCaseImage(CASE_ID);
    expect(image?.jpeg).toBeInstanceOf(Uint8Array);
    expect([...image!.jpeg]).toEqual([...caseImage.jpeg]);
  });

  it('refuses an image that is not the approved one', async () => {
    const { technician } = await openTabs();
    const other = { ...sharedCase, id: 'case_hp_0002' };
    const audit = { ...approvalAudit, id: 'case_hp_0002__approved', target: { kind: 'case', id: 'case_hp_0002' } } as AuditEvent;
    await expect(technician.approveCase({ sharedCase: other, audit, image: { ...caseImage, sha256: 'f'.repeat(64) } }))
      .rejects.toThrow('image does not match');
  });

  it('shows the lost connection, queues the write and delivers it once after reconnecting', async () => {
    const { technician, network, db } = await openTabs();
    const states: ConnectionStatus[] = [];
    technician.watchStatus((s) => states.push(s));
    await vi.waitFor(() => expect(states.at(-1)?.online).toBe(true));

    await disableNetwork(db);
    await vi.waitFor(() => expect(states.at(-1)?.online).toBe(false));
    const pending = technician.put('messages', message('msg_offline'));
    await vi.waitFor(() => expect(states.at(-1)?.pendingWrites).toBe(1));
    expect(await network.list('messages', { caseId: CASE_ID })).toHaveLength(0);

    await enableNetwork(db);
    await pending;
    await vi.waitFor(() => expect(states.at(-1)).toMatchObject({ online: true, pendingWrites: 0 }));
    expect(await network.list('messages', { caseId: CASE_ID })).toHaveLength(1);
  });

  it('releases every subscription when the member’s roles change', async () => {
    const { technician, network, db, demoId } = await openTabs();
    const onChange = vi.fn();
    network.subscribe('messages', { caseId: CASE_ID }, onChange);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const states: ConnectionStatus[] = [];
    network.watchStatus((s) => states.push(s));

    await setDoc(doc(db, `demos/${demoId}/memberships/${UID}`), {
      ...net.Membership[0], uid: UID, roleIds: ['net_admin'], sides: ['network'], permissions: permissionsFor(['net_admin']),
      grantedBy: UID,
    });
    await vi.waitFor(() => expect(states.at(-1)?.released).toBe('role_changed'));
    await technician.put('messages', message('msg_after_role')).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 300));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(() => network.subscribe('messages', { caseId: CASE_ID }, vi.fn())).toThrow('released');
  });

  it('close releases subscriptions at the end of a session', async () => {
    const { technician, network } = await openTabs();
    const onChange = vi.fn();
    network.subscribeDoc('cases', CASE_ID, onChange);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    network.close();
    const c = (await technician.get('cases', CASE_ID))!;
    await technician.put('cases', { ...c, claimId: 'claim_closed' });
    await new Promise((r) => setTimeout(r, 300));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

it('delivers one approved export and the exact network reply to independent app contexts', async () => {
  const owner = client();
  const demoId = await sandbox(owner);
  async function openMember(role: 'tech_owner' | 'net_support') {
    const uid = 'uid-' + role;
    const technicianId = role === 'tech_owner' ? 'tech_01' : null;
    const access = expandAccess([role]);
    const code = newDemoId();
    await setDoc(doc(owner, 'demos', demoId, 'joinCodes', code), {
      roleIds: [role], technicianId, createdBy: UID, expiresAt: Timestamp.fromMillis(Date.now() + 300_000),
    });
    const db = client(uid);
    await setDoc(doc(db, 'demos', demoId, 'memberships', uid), {
      ...net.Membership[0], ...access, uid, technicianId, companyId: technicianId ? 'co_tech_01' : null,
      grantedBy: null, joinCode: code,
    });
    const sandbox = await firestoreSandbox({ db, uid }, demoId);
    repos.push(sandbox.repo);
    return createAppContext(sandbox);
  }
  vi.stubGlobal('location', new URL('http://localhost/?case=' + CASE_ID));
  try {
    const tech = await openMember('tech_owner');
    vi.stubGlobal('location', new URL('http://localhost/?case=other_case'));
    vi.stubGlobal('history', { replaceState: vi.fn() });
    const support = await openMember('net_support');
    expect(tech.session.uid).not.toBe(support.session.uid);
    expect(tech.session.roles.map(r => r.id)).toEqual(['tech_owner']);
    expect(support.session.roles.map(r => r.id)).toEqual(['net_support']);
    const audit: AuditEvent = {
      ...approvalAudit,
      actor: { uid: tech.session.uid, roleIds: tech.session.membership.roleIds, technicianId: tech.technicianId },
    };
    const report = { sharedCase, audit, image: caseImage };
    await expect(tech.repo.get('cases', 'case_missing')).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(tech.repo.getCaseImage('case_missing')).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await tech.repo.approveCase(report)).toBe(true);
    expect(await tech.repo.approveCase(report)).toBe(false);
    const cases = await support.repo.list('cases');
    expect(cases).toEqual([sharedCase]);
    support.openCase(cases[0].id);
    expect(support.activeCaseId).toBe(tech.activeCaseId);
    expect(await support.repo.getCaseImage(tech.activeCaseId)).toEqual(caseImage);
    const receive = vi.fn();
    const stop = tech.repo.subscribe('messages', { caseId: tech.activeCaseId }, receive);
    try {
      await vi.waitFor(() => expect(receive).toHaveBeenCalledWith([]));
      const reply = { ...message('reply_01', support.activeCaseId), text: 'Clean the heat exchanger first; the manual covers it.',
        from: { role: 'net_support' as const, id: support.session.uid } };
      await support.repo.put('messages', reply);
      await vi.waitFor(() => expect(receive).toHaveBeenLastCalledWith([reply]));
    } finally { stop(); }
  } finally { vi.unstubAllGlobals(); }
});
