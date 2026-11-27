import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import { joinDemoSession, newDemoId, signInDemoClient } from '../../../../src/data/demo-session/join';

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock('../../../../src/lib/firebase/auth', () => ({ ensureSignedIn: signIn }));

afterEach(() => vi.clearAllMocks());

describe('demo client entry', () => {
  it('generates sandbox locators and secrets from the unambiguous alphabet', () => {
    expect(newDemoId()).toMatch(/^[2-9A-HJ-NP-Z]{12}$/);
  });

  it.each(['', 'tech_01', 'AAAAAAAAAAAA-AAAA/AAAAAAA', 'AAAAAAAAAAAA-000000000000', 'A-B-C'])(
    'rejects malformed code %j before opening a Firestore path', async code => {
      await expect(joinDemoSession({ db: {} as Firestore, uid: 'phone' }, code)).rejects.toThrow('Invalid join code');
    },
  );

  it.each([null, { uid: 'account', isAnonymous: false }])('requires an anonymous identity', async user => {
    signIn.mockResolvedValue(user);
    await expect(signInDemoClient()).rejects.toThrow('anonymous sign-in');
  });
});
