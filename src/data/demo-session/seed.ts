import {
  Bytes, doc, getDocFromServer, Timestamp, writeBatch, type DocumentReference, type WriteBatch,
} from 'firebase/firestore';
import { checkCaseImage, permissionsFor, type AuditEvent, type Membership } from '../../domain';
import { buildSeed } from '../memory/seed';
import { walkthroughImage } from '../memory/seed/images';
import { demoDocument, DEMO_TECHNICIAN, newDemoId, type DemoClient } from './join';

function ownerMembership(uid: string, now: string): Membership {
  const roleIds: Membership['roleIds'] = ['net_admin', 'tech_owner'];
  return {
    uid, ...DEMO_TECHNICIAN, sides: ['network', 'technician'], roleIds,
    permissions: permissionsFor(roleIds), grantedAt: now, grantedBy: null, joinCode: null,
  };
}

function writeFixtures(batch: WriteBatch, demo: DocumentReference, owner: Membership) {
  const seed = buildSeed(new Date(owner.grantedAt));
  const technicianId = DEMO_TECHNICIAN.technicianId;
  const actor = { uid: owner.uid, roleIds: owner.roleIds, technicianId };

  for (const name of ['roles', 'networks', 'companies', 'devices', 'devicePacks', 'stopRules',
    'partStock', 'docLibrary', 'workOrders', 'visits', 'cases', 'claims'] as const) {
    for (const record of seed[name] ?? []) batch.set(doc(demo, name, record.id), record);
  }
  for (const t of seed.technicians ?? []) {
    batch.set(doc(demo, 'technicians', t.id), { ...t, uids: t.id === technicianId ? [owner.uid] : [] });
  }
  for (const m of seed.messages ?? []) batch.set(doc(demo, 'cases', m.caseId, 'messages', m.id), m);
  for (const e of seed.auditEvents ?? []) batch.set(doc(demo, 'auditEvents', e.id), { ...e, actor });

  function audited(target: AuditEvent['target'], verb: string, action: AuditEvent['action']) {
    const event: AuditEvent = {
      id: `${target.id}__${verb}`, networkId: owner.networkId, action, target, at: owner.grantedAt,
      actor,
      summary: 'Initialized approved demo fixture.', before: null, after: verb,
    };
    batch.set(doc(demo, 'auditEvents', event.id), event);
  }

  for (const action of seed.fieldActions ?? []) {
    batch.set(doc(demo, 'fieldActions', action.id), {
      ...action, draftedBy: { ...action.draftedBy, origin: 'demo_fixture' },
    });
    audited({ kind: 'fieldAction', id: action.id }, 'approved', 'fieldaction.approved');
  }
  for (const c of seed.cases ?? []) {
    const image = walkthroughImage(c);
    if (image) {
      checkCaseImage(c, image);
      batch.set(doc(demo, 'cases', c.id, 'image', 'main'), { ...image, jpeg: Bytes.fromUint8Array(image.jpeg) });
    }
    if (!seed.auditEvents?.some(e => e.id === c.id + '__approved')) {
      audited({ kind: 'case', id: c.id }, 'approved', 'payload.approved');
    }
  }
}

async function previouslySeeded({ db, uid }: DemoClient, demoId: string): Promise<boolean> {
  const demo = demoDocument(db, demoId);
  if (!(await getDocFromServer(doc(demo, 'memberships', uid))).exists()) return false;
  const root = await getDocFromServer(demo);
  if (root.data()?.ownerUid !== uid) throw new Error('Only the demo owner can seed this session.');
  if (root.data()?.expiresAt.toMillis() <= Date.now()) throw new Error('This demo session expired.');
  return true;
}

/** Supply the same demoId on retry. The root, membership and fixtures either all commit or none do. */
export async function seedDemoSession(client: DemoClient, demoId = newDemoId()): Promise<string> {
  if (await previouslySeeded(client, demoId)) return demoId;
  const demo = demoDocument(client.db, demoId);
  const now = new Date();
  const owner = ownerMembership(client.uid, now.toISOString());
  const batch = writeBatch(client.db);
  batch.set(demo, {
    id: demoId, ownerUid: client.uid, createdAt: now.toISOString(),
    expiresAt: Timestamp.fromMillis(now.getTime() + 7 * 86_400_000), seedVersion: '2',
  });
  batch.set(doc(demo, 'memberships', owner.uid), owner);
  writeFixtures(batch, demo, owner);
  try {
    await batch.commit();
  } catch (error) {
    // A simultaneous first seed can win between the membership read and the create-only root write.
    if ((error as { code?: string }).code !== 'permission-denied' || !await previouslySeeded(client, demoId)) throw error;
  }
  return demoId;
}

/** Switch to the returned fresh sandbox. Existing devices retain their previous sandbox until it expires. */
export async function resetDemoSession(client: DemoClient, currentDemoId: string, nextDemoId = newDemoId()): Promise<string> {
  const current = await getDocFromServer(demoDocument(client.db, currentDemoId));
  if (current.data()?.ownerUid !== client.uid) throw new Error('Only the demo owner can reset this session.');
  if (currentDemoId === nextDemoId) throw new Error('Reset requires a new demo ID.');
  return seedDemoSession(client, nextDemoId);
}
