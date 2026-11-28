/**
 * Test-only page served on the app's origin, so it shares the app's anonymous identity and draft store
 * (IndexedDB). It creates a sandbox, joins it with a code, and stores a captured, masked draft through
 * the same functions a device uses; the scenario itself runs on the app's screens. Firebase config comes
 * from the same `.env.local` as the app.
 */
import '../../../../src/lib/firebase/app';
import { issueJoinCode, joinDemoSession, signInDemoClient } from '../../../../src/data/demo-session/join';
import { seedDemoSession } from '../../../../src/data/demo-session/seed';
import type { ActiveCaseDraft } from '../../../../src/domain';
import { openDraftStore } from '../../../../src/lib/drafts/activeCaseDraft';
import { maskForCloud } from '../../../../src/lib/privacy/payload';

/** What capture, check and masking leave on the device for the heat pump photo of the demo pack. */
async function heatPumpDraft(caseId: string): Promise<ActiveCaseDraft> {
  const card = {
    equipment: 'Aurel AW-9 outdoor heat pump', serialNumber: 'AW9-25-1182', severity: 'LOW' as const,
    symptom: 'E-HP stop after 20 min; outdoor fins blocked by leaves, delta T 11.2 K.', workDone: null, nextStep: null,
  };
  const rawPhoto = await (await fetch('/demo/heat-pump/images/hp-01.png')).blob();
  const masks = [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }];
  const now = new Date().toISOString();
  return {
    id: caseId, visitId: 'visit_hp_0001', workOrderId: 'wo_hp_0001', deviceId: 'dev_hp_0001',
    rawPhoto, maskedExport: await maskForCloud(rawPhoto, masks), masks, note: 'Fins packed with leaves on the north side.', card,
    review: { photoCheck: 'OK', privacy: 'PERSONAL_DATA', card, findings: [
      { kind: 'face', cell: 'top-right', description: 'Face in the window' },
      { kind: 'phone_number', cell: 'left', description: 'Phone on a note' },
    ] },
    site: null, startedAt: now, updatedAt: now,
  };
}

const probe = {
  async seed() {
    const client = await signInDemoClient();
    const demoId = await seedDemoSession(client);
    return { uid: client.uid, demoId, code: await issueJoinCode(client, demoId) };
  },
  async join(code: string) {
    const client = await signInDemoClient();
    await joinDemoSession(client, code);
    return { uid: client.uid };
  },
  async draft(caseId: string) {
    const store = await openDraftStore();
    try {
      await store.save(await heatPumpDraft(caseId));
    } finally {
      store.close();
    }
    return caseId;
  },
};

Object.assign(globalThis, { probe });
document.title = 'ready';
