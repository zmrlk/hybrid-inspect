import { readFileSync } from 'node:fs';
import { get } from 'svelte/store';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { Timestamp, connectFirestoreEmulator, doc, getFirestore, setDoc, terminate, writeBatch, type Firestore } from 'firebase/firestore';
import type { AppSession } from '../../src/app/context.svelte';
import { createFirestoreRepository, type FirestoreRepository } from '../../src/data/firestore/repository';
import { newDemoId } from '../../src/data/demo-session/join';
import { DEFAULT_ROLES, permissionsFor, type DocLibraryEntry, type FieldAction, type Membership, type RoleId } from '../../src/domain';
import { openLibrary } from '../../src/screens/network/library/library';

const PROJECT_ID = 'carnet-c6be0';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const ENGINEER = 'uid-library-engineer';
const SUPPORT = 'uid-library-support';

const example = (name: string) =>
  JSON.parse(readFileSync(`contracts/examples/${name}.json`, 'utf8')) as Record<string, Record<string, unknown>[]>;
const net = example('network');
const hp = example('case-1-heat-pump-fix-on-site');
const approved = hp.FieldAction[0] as unknown as FieldAction;
const draft: FieldAction = {
  ...approved, id: 'fa_aw9_sensor', displayCode: 'FA-109', status: 'ai_draft', approvedBy: null,
  draftedBy: { origin: 'in_cloud', at: '2026-11-28T10:00:00Z' },
};
const proposed = net.DocLibraryEntry[0] as unknown as DocLibraryEntry;

const membership = (uid: string, roleIds: RoleId[]): Membership => ({
  ...(net.Membership[0] as unknown as Membership), uid, roleIds, permissions: permissionsFor(roleIds),
  sides: ['network'], technicianId: null, companyId: null, grantedBy: ENGINEER, joinCode: null,
});

const users: { app: FirebaseApp; db: Firestore; repo: FirestoreRepository }[] = [];
let demoId = '';

function connect(uid: string) {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `network-library-${uid}-${users.length}-${Math.random()}`);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return { app, db };
}

function library(uid: string, roleId: RoleId) {
  const role = DEFAULT_ROLES.find((r) => r.id === roleId)!;
  const { app, db } = connect(uid);
  const repo = createFirestoreRepository(db, demoId, uid);
  users.push({ app, db, repo });
  const session = { uid, role, membership: membership(uid, [roleId]), can: (p) => !p || role.permissions.includes(p) } as AppSession;
  return { repo, lib: openLibrary({ repo, session }) };
}

beforeAll(async () => {
  const { app, db } = connect(ENGINEER);
  demoId = newDemoId();
  const at = (path: string) => doc(db, `demos/${demoId}/${path}`);
  const b = writeBatch(db);
  b.set(doc(db, `demos/${demoId}`), { ...net.Demo[0], id: demoId, ownerUid: ENGINEER, expiresAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
  b.set(at(`memberships/${ENGINEER}`), membership(ENGINEER, ['net_admin']));
  for (const role of DEFAULT_ROLES) b.set(at(`roles/${role.id}`), role);
  b.set(at('networks/net_tavmelby'), net.Network[0]);
  b.set(at(`devicePacks/${hp.DevicePack[0].id}`), hp.DevicePack[0]);
  b.set(at(`docLibrary/${hp.DocLibraryEntry[0].id}`), hp.DocLibraryEntry[0]);
  b.set(at(`docLibrary/${proposed.id}`), proposed);
  b.set(at(`fieldActions/${draft.id}`), draft);
  b.set(at('fieldActions/fa_aw9_unaudited'), { ...draft, id: 'fa_aw9_unaudited', displayCode: 'FA-110' });
  await b.commit();
  // Technical support joins with a code, as a second person would in the app.
  const code = 'SUPPORT0001';
  await setDoc(at(`joinCodes/${code}`), { roleIds: ['net_support'], technicianId: null, expiresAt: Timestamp.fromMillis(Date.now() + 300_000), createdBy: ENGINEER });
  const support = connect(SUPPORT);
  await setDoc(doc(support.db, `demos/${demoId}/memberships/${SUPPORT}`), { ...membership(SUPPORT, ['net_support']), grantedBy: null, joinCode: code });
  await terminate(support.db);
  await deleteApp(support.app);
  // From here on the owner acts only as the knowledge engineer.
  await setDoc(at(`memberships/${ENGINEER}`), membership(ENGINEER, ['net_knowledge']));
  await terminate(db);
  await deleteApp(app);
});

afterAll(async () => {
  for (const u of users) {
    u.repo.close();
    await terminate(u.db);
    await deleteApp(u.app);
  }
});

describe('network library on Firestore rules', () => {
  it('technical support cannot release a draft', async () => {
    const { repo, lib } = library(SUPPORT, 'net_support');
    await vi.waitFor(() => expect(get(lib).ready).toBe(true));
    expect(get(lib).actions.map((a) => a.id)).not.toContain(draft.id);
    await expect(lib.approve(draft, get(lib))).rejects.toThrow(/fieldaction.approve/);
    // The rules refuse the write itself, not only the screen.
    await expect(repo.put('fieldActions', { ...draft, status: 'approved', approvedBy: { engineerId: SUPPORT, at: '2026-11-28T10:00:00Z' } }))
      .rejects.toThrow(/permission/i);
    lib.dispose();
  });

  it('the knowledge engineer verifies a document, releases a cited draft and withdraws it', async () => {
    const { repo, lib } = library(ENGINEER, 'net_knowledge');
    await vi.waitFor(() => expect(get(lib).actions.some((a) => a.id === draft.id)).toBe(true));

    await lib.verify(get(lib).docs.find((d) => d.id === proposed.id)!);
    expect(await repo.get('docLibrary', proposed.id)).toMatchObject({ status: 'verified', verifiedBy: { id: ENGINEER } });

    // The screen's own code path: the rules accept a status change only after its `{id}__{status}` event exists.
    const writes: string[] = [];
    const put = repo.put.bind(repo);
    vi.spyOn(repo, 'put').mockImplementation(async (c, d) => {
      await put(c, d);
      writes.push(`${c}/${(d as { id: string }).id}`);
    });
    await lib.approve(draft, get(lib));
    expect(await repo.get('fieldActions', draft.id)).toMatchObject({ status: 'approved', approvedBy: { engineerId: ENGINEER } });
    await lib.withdraw((await repo.get('fieldActions', draft.id))!);
    expect((await repo.get('fieldActions', draft.id))?.status).toBe('withdrawn');
    expect(writes).toEqual([
      `auditEvents/${draft.id}__approved`, `fieldActions/${draft.id}`,
      `auditEvents/${draft.id}__withdrawn`, `fieldActions/${draft.id}`,
    ]);

    // Control: the same engineer changing a status without its audit event is refused.
    const unaudited = (await repo.get('fieldActions', 'fa_aw9_unaudited'))!;
    await expect(put('fieldActions', { ...unaudited, status: 'approved', approvedBy: { engineerId: ENGINEER, at: '2026-11-28T10:00:00Z' } }))
      .rejects.toThrow(/permission/i);
    lib.dispose();
  });
});
