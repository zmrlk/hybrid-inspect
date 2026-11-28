/**
 * Test-only page served on the app's origin, so it shares the app's anonymous identity and draft store
 * (IndexedDB). It creates a sandbox, joins it with a code, and stores a captured, masked draft through
 * the same functions a device uses; the scenario itself runs on the app's screens. Firebase config comes
 * from the same `.env.local` as the app.
 */
import '../../../../src/lib/firebase/app';
import { issueJoinCode, joinDemoSession, newDemoId, signInDemoClient } from '../../../../src/data/demo-session/join';
import { seedDemoSession } from '../../../../src/data/demo-session/seed';
import type { ActiveCaseDraft } from '../../../../src/domain';
import { openDraftStore } from '../../../../src/lib/drafts/activeCaseDraft';
import { maskForCloud } from '../../../../src/lib/privacy/payload';
// The approved C-2290 photo of the walkthrough: case-03 with the glare that hides the serial.
import c2290Photo from '../../../../src/data/memory/seed/images/C-2290.jpg?url';

/** The two drafts the hosted spec sends to the decision gateway: a clear repair and a claim with missing evidence. */
const DRAFTS = {
  heat_pump: {
    photo: '/demo/heat-pump/images/hp-01.png', note: 'Fins packed with leaves on the north side.', visitId: 'visit_hp_0001', workOrderId: 'wo_hp_0001', deviceId: 'dev_hp_0001',
    masks: [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }],
    card: {
      equipment: 'Tavmelby AW-9 outdoor heat pump', serialNumber: 'AW9-25-1182', severity: 'LOW' as const,
      symptom: 'E-HP stop after 20 min; outdoor fins blocked by leaves, delta T 11.2 K.', workDone: null, nextStep: null,
    },
  },
  // The noon visit of the walkthrough (case C-2290): nameplate unreadable, no commissioning record on file.
  unreadable_nameplate: {
    photo: c2290Photo, note: 'Drip under the pump since this morning.', visitId: 'visit_0010', workOrderId: 'wo_0010', deviceId: 'dev_0010',
    masks: [{ x: 0, y: 0, width: 40, height: 40 }],
    card: {
      equipment: 'Halvorn HX-1200 Mk II circulation pump', serialNumber: null, severity: 'MEDIUM' as const,
      symptom: 'Seal weeping at the shaft; nameplate unreadable because of glare, serial number not visible.', workDone: null, nextStep: null,
    },
  },
} as const;

/** What capture, check and masking leave on the device for one of {@link DRAFTS}. */
async function captured(caseId: string, kind: keyof typeof DRAFTS): Promise<ActiveCaseDraft> {
  const { photo, masks, note, card: fixed, ...ids } = DRAFTS[kind];
  const card = { ...fixed };
  const rawPhoto = await (await fetch(photo)).blob();
  const now = new Date().toISOString();
  return {
    id: caseId, ...ids,
    rawPhoto, maskedExport: await maskForCloud(rawPhoto, [...masks]), masks: [...masks], note, card,
    review: { photoCheck: 'OK', privacy: 'PERSONAL_DATA', card, findings: [
      { kind: 'face', cell: 'top-right', description: 'Face in the window' },
      { kind: 'phone_number', cell: 'left', description: 'Phone on a note' },
    ] },
    site: null, startedAt: now, updatedAt: now,
  };
}

/** The first call of a fresh page can come before Firestore's channel is up; it reports `unavailable`. */
async function whenOnline<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if ((error as { code?: string }).code !== 'unavailable' || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

const probe = {
  async seed() {
    const client = await signInDemoClient();
    const demoId = newDemoId();
    // Seeding is idempotent for one demoId, so a retry cannot create a second sandbox.
    await whenOnline(() => seedDemoSession(client, demoId));
    return { uid: client.uid, demoId, code: await whenOnline(() => issueJoinCode(client, demoId)) };
  },
  async join(code: string) {
    const client = await signInDemoClient();
    await whenOnline(() => joinDemoSession(client, code));
    return { uid: client.uid };
  },
  /** `caseId` or `caseId|kind` with a key of {@link DRAFTS}; the heat pump is the default. */
  async draft(arg: string) {
    const [caseId, kind = 'heat_pump'] = arg.split('|') as [string, keyof typeof DRAFTS | undefined];
    const store = await openDraftStore();
    try {
      await store.save(await captured(caseId, kind));
    } finally {
      store.close();
    }
    return caseId;
  },
};

Object.assign(globalThis, { probe });
document.title = 'ready';
