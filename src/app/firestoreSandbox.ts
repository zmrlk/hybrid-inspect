import { doc, getDocFromServer } from 'firebase/firestore';
import { MembershipSpec, parse } from '../domain';
import { demoDocument, type DemoClient } from '../data/demo-session/join';
import { createFirestoreRepository } from '../data/firestore/repository';

/** Opens an existing membership with the identity of the authenticated client. */
export async function firestoreSandbox({ db, uid }: DemoClient, demoId: string) {
  const ref = demoDocument(db, demoId);
  const [demo, member] = await Promise.all([
    getDocFromServer(ref), getDocFromServer(doc(ref, 'memberships', uid)),
  ]);
  if (!demo.exists() || demo.get('expiresAt')?.toMillis() <= Date.now()) throw new Error('Demo expired.');
  const membership = parse(MembershipSpec, member.data());
  const ownerUid = demo.get('ownerUid');
  if (membership.uid !== uid || typeof ownerUid !== 'string') throw new Error('Invalid demo membership.');
  return { uid, demoId, ownerUid, membership, repo: createFirestoreRepository(db, demoId, uid) };
}
