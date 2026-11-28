import { createHash } from 'node:crypto';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  Timestamp, collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer,
  getFirestore, setDoc, terminate, updateDoc,
} from 'firebase/firestore';
import { afterAll, describe, expect, it } from 'vitest';
import { createFirestoreRepository } from '../../../src/data/firestore/repository';
import { issueJoinCode, joinDemoSession, newDemoId, type DemoClient } from '../../../src/data/demo-session/join';
import { prototypeQueueEntry } from '../../../src/data/memory/seed/prototype';
import { resetDemoSession, seedDemoSession } from '../../../src/data/demo-session/seed';

const apps: FirebaseApp[] = [];
function device(): DemoClient {
  const uid = 'device-' + crypto.randomUUID();
  const app = initializeApp({ projectId: 'carnet-c6be0', apiKey: 'emulator' }, uid);
  apps.push(app);
  const db = getFirestore(app);
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, user_id: uid } });
  return { db, uid };
}

afterAll(async () => {
  for (const app of apps) {
    await terminate(getFirestore(app));
    await deleteApp(app);
  }
});

describe('demo sessions on Firestore', () => {
  it('grants two other devices the same technician cases with one reusable code', async () => {
    const owner = device();
    const demoId = await seedDemoSession(owner);
    const code = await issueJoinCode(owner, demoId);
    const secret = code.split('-')[1];
    const laptop = createFirestoreRepository(owner.db, demoId, owner.uid);
    try {
      const cases = await laptop.list('cases');
      expect(cases.map(c => c.id).sort()).toEqual(['C-2284', 'C-2288', 'C-2290', 'C-2291']);
      for (const c of cases) {
        const claim = c.claimId ? await laptop.get('claims', c.claimId) : null;
        expect(prototypeQueueEntry(c, claim ?? undefined), c.id).toBeDefined();
      }
      expect(await laptop.list('messages', { caseId: 'C-2284' })).toHaveLength(2);
      expect((await laptop.list('auditEvents')).filter(e => e.target.id === 'C-2284')).toHaveLength(3);
      expect(await laptop.get('partStock', 'stock_wh_main_aw9hc')).toMatchObject({ qty: 8 });
      expect(await laptop.list('visits', { technicianId: 'tech_01' })).toHaveLength(4);
      expect(cases.every(c => c.decision?.origin === 'demo_fixture' && c.payload.imageStored)).toBe(true);
      for (const record of cases) {
        const image = await laptop.getCaseImage(record.id);
        expect(image!.sha256).toBe(record.payload.imageSha256);
        expect(createHash('sha256').update(image!.jpeg).digest('hex')).toBe(record.payload.imageSha256);
        expect(record.payload.maskCount).toBe(record.id === 'C-2284' ? 2 : 0);
        expect(record.payload.site?.contactPhone ?? null).toBeNull();
      }
      for (const phone of [device(), device()]) {
        expect(await joinDemoSession(phone, code.toLowerCase())).toBe(demoId);
        const mobile = createFirestoreRepository(phone.db, demoId, phone.uid);
        try {
          expect(await mobile.get('memberships', phone.uid)).toMatchObject({
            roleIds: ['tech_owner'], sides: ['technician'], technicianId: 'tech_01',
          });
          expect(await mobile.list('cases', { technicianId: 'tech_01' })).toEqual(cases);
        } finally {
          mobile.close();
        }
      }
      const denied = { code: 'permission-denied' };
      await expect(getDocsFromServer(collection(owner.db, 'demos', demoId, 'joinCodes'))).rejects.toMatchObject(denied);
      const outsider = device();
      await expect(getDocFromServer(doc(outsider.db, 'demos', demoId, 'joinCodes', secret))).rejects.toMatchObject(denied);
      const member = await laptop.get('memberships', owner.uid);
      await expect(setDoc(doc(outsider.db, 'demos', demoId, 'memberships', outsider.uid), {
        ...member, uid: outsider.uid, joinCode: secret,
      })).rejects.toMatchObject(denied);
      await expect(joinDemoSession(outsider, demoId + '-' + newDemoId())).rejects.toMatchObject(denied);
    } finally {
      laptop.close();
    }
  });

  it('refuses expired invites at redemption time on the server', async () => {
    const owner = device();
    const demoId = await seedDemoSession(owner);
    const secret = newDemoId();
    const expiry = Date.now() + 1500;
    await setDoc(doc(owner.db, 'demos', demoId, 'joinCodes', secret), {
      roleIds: ['tech_owner'], technicianId: 'tech_01', createdBy: owner.uid, expiresAt: Timestamp.fromMillis(expiry),
    });
    await new Promise(resolve => setTimeout(resolve, Math.max(0, expiry - Date.now()) + 100));
    await expect(joinDemoSession(device(), demoId + '-' + secret)).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('seeds once across concurrent requests and retries, and resets only for the owner', async () => {
    const owner = device();
    const id = newDemoId();
    await Promise.all([seedDemoSession(owner, id), seedDemoSession(owner, id)]);
    const part = (client: DemoClient, sandbox: string) => doc(client.db, 'demos', sandbox, 'partStock', 'stock_wh_main_imp850');
    await updateDoc(part(owner, id), { qty: 42 });
    await seedDemoSession(owner, id);
    expect((await getDocFromServer(part(owner, id))).data()?.qty).toBe(42);
    expect((await getDocsFromServer(collection(owner.db, 'demos', id, 'cases'))).size).toBe(4);
    expect((await getDocsFromServer(collection(owner.db, 'demos', id, 'memberships'))).size).toBe(1);
    const claimStatus = async (claimId: string) => (await getDocFromServer(doc(owner.db, 'demos', id, 'claims', claimId))).data()?.status;
    expect(await claimStatus('claim_hx_2290')).toBe('submitted');
    expect(await claimStatus('claim_ip_0003')).toBe('draft');
    const other = device();
    const otherId = await seedDemoSession(other);
    await updateDoc(part(other, otherId), { qty: 17 });
    const phone = device();
    await joinDemoSession(phone, await issueJoinCode(owner, id));
    await expect(resetDemoSession(phone, id)).rejects.toThrow('Only the demo owner');
    await expect(resetDemoSession(other, id)).rejects.toMatchObject({ code: 'permission-denied' });
    const resetId = await resetDemoSession(owner, id);
    expect(resetId).not.toBe(id);
    expect((await getDocFromServer(part(owner, resetId))).data()?.qty).toBe(2);
    expect((await getDocFromServer(part(other, otherId))).data()?.qty).toBe(17);
  });
});
