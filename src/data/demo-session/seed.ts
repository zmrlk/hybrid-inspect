import {
  doc, getDocFromServer, Timestamp, writeBatch, type DocumentReference, type WriteBatch,
} from 'firebase/firestore';
import { permissionsFor, type AuditEvent, type Membership } from '../../domain';
import { buildSeed } from '../memory/seed';
import { demoDocument, DEMO_TECHNICIAN, newDemoId, type DemoClient } from './join';

function ownerMembership(uid: string, now: string): Membership {
  const roleIds: Membership['roleIds'] = ['net_admin', 'tech_owner'];
  return {
    uid, ...DEMO_TECHNICIAN, sides: ['network', 'technician'], roleIds,
    permissions: permissionsFor(roleIds), grantedAt: now, grantedBy: null, joinCode: null,
  };
}

/** Only the three walkthrough cases belong to the demo technician. The rest of the network keeps its own visits. */
function writeFixtures(batch: WriteBatch, demo: DocumentReference, owner: Membership) {
  const seed = buildSeed();
  const cases = seed.cases ?? [];
  const caseWorkOrders = new Set(cases.map(c => c.workOrderId));
  const caseVisits = new Set(cases.map(c => c.visitId));
  const technicianId = DEMO_TECHNICIAN.technicianId;

  for (const name of ['roles', 'networks', 'companies', 'devices', 'devicePacks', 'stopRules', 'partStock', 'docLibrary'] as const) {
    for (const record of seed[name] ?? []) batch.set(doc(demo, name, record.id), record);
  }
  for (const t of seed.technicians ?? []) {
    batch.set(doc(demo, 'technicians', t.id), { ...t, uids: t.id === technicianId ? [owner.uid] : [] });
  }
  for (const work of seed.workOrders ?? []) {
    batch.set(doc(demo, 'workOrders', work.id), {
      ...work, assignedTechnicianId: caseWorkOrders.has(work.id) ? technicianId : work.assignedTechnicianId,
    });
  }
  for (const visit of seed.visits ?? []) {
    batch.set(doc(demo, 'visits', visit.id), {
      ...visit, technicianId: caseVisits.has(visit.id) ? technicianId : visit.technicianId,
    });
  }

  function audited(target: AuditEvent['target'], verb: string, action: AuditEvent['action']) {
    const event: AuditEvent = {
      id: `${target.id}__${verb}`, networkId: owner.networkId, action, target, at: owner.grantedAt,
      actor: { uid: owner.uid, roleIds: owner.roleIds, technicianId },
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
  for (const c of cases) {
    const decision = c.decision && {
      ...c.decision, origin: 'demo_fixture', ms: 0, bytesSent: 0,
      docAnswer: { ...c.decision.docAnswer, origin: 'demo_fixture', ms: 0, bytesSent: 0 },
    };
    batch.set(doc(demo, 'cases', c.id), {
      ...c, technicianId, decision, payload: { ...c.payload, imageStored: false },
    });
    audited({ kind: 'case', id: c.id }, 'approved', 'payload.approved');
  }
  // The walkthrough starts before the network reviews the claim or ships a replacement.
  for (const claim of seed.claims ?? []) {
    batch.set(doc(demo, 'claims', claim.id), {
      ...claim, technicianId, status: 'draft', decision: null, check: null, infoRequests: [],
      history: [{ status: 'draft', at: owner.grantedAt, by: { role: 'tech_owner', id: technicianId } }],
    });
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
    expiresAt: Timestamp.fromMillis(now.getTime() + 7 * 86_400_000), seedVersion: '1',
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
