/**
 * Test-only page served on the app's origin, so it shares the app's anonymous identity (IndexedDB).
 * It creates a sandbox and joins it with a code through the same functions a device uses; the
 * scenario itself runs on the app's screens. Firebase config comes from the same `.env.local` as the app.
 */
import '../../../../src/lib/firebase/app';
import { issueJoinCode, joinDemoSession, signInDemoClient } from '../../../../src/data/demo-session/join';
import { seedDemoSession } from '../../../../src/data/demo-session/seed';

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
};

Object.assign(globalThis, { probe });
document.title = 'ready';
