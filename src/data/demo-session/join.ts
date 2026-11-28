import {
  doc, getFirestore, runTransaction, setDoc, Timestamp, type Firestore,
} from 'firebase/firestore';
import { permissionsFor, type Membership } from '../../domain';

export interface DemoClient {
  db: Firestore;
  uid: string;
}

/** Restores the browser's anonymous identity before any demo data can be written. */
export async function signInDemoClient(): Promise<DemoClient> {
  const { ensureSignedIn } = await import('../../lib/firebase/auth');
  const user = await ensureSignedIn();
  if (!user?.isAnonymous) throw new Error('An anonymous sign-in is required for the demo.');
  return { db: getFirestore(), uid: user.uid };
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const SEGMENT = /^[2-9A-HJ-NP-Z]{12}$/;
export const DEMO_TECHNICIAN = { technicianId: 'tech_01', companyId: 'co_tech_01', networkId: 'net_tavmelby' };

/** Twelve uniformly random base-32 characters. The sandbox locator and invite secret are independent. */
export function newDemoId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => ALPHABET[b % ALPHABET.length]).join('');
}

export function demoDocument(db: Firestore, demoId: string) {
  if (!SEGMENT.test(demoId)) throw new Error('Invalid demo ID.');
  return doc(db, 'demos', demoId);
}

export async function issueJoinCode({ db, uid }: DemoClient, demoId: string): Promise<string> {
  const demo = demoDocument(db, demoId);
  const secret = newDemoId();
  await setDoc(doc(demo, 'joinCodes', secret), {
    roleIds: ['tech_owner'], technicianId: DEMO_TECHNICIAN.technicianId,
    createdBy: uid, expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60_000),
  });
  return `${demoId}-${secret}`;
}

/** The first group locates the sandbox. Only Firestore checks the secret, its expiry and its grant. */
export async function joinDemoSession({ db, uid }: DemoClient, code: string): Promise<string> {
  const groups = code.trim().toUpperCase().split('-');
  if (groups.length !== 2 || !groups.every(part => SEGMENT.test(part))) throw new Error('Invalid join code.');
  const [demoId, secret] = groups;
  const member = doc(demoDocument(db, demoId), 'memberships', uid);
  const membership: Membership = {
    uid, ...DEMO_TECHNICIAN, roleIds: ['tech_owner'], sides: ['technician'], permissions: permissionsFor(['tech_owner']),
    grantedAt: new Date().toISOString(), grantedBy: null, joinCode: secret,
  };
  await runTransaction(db, async transaction => {
    if ((await transaction.get(member)).exists()) throw new Error('This device is already a member of the demo.');
    transaction.set(member, membership);
  });
  return demoId;
}
