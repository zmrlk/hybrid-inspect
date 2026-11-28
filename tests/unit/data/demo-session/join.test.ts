import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import { DEMO_TECHNICIAN, joinDemoSession, newDemoId, signInDemoClient } from '../../../../src/data/demo-session/join';
import { buildSeed } from '../../../../src/data/memory/seed';
import { STOP_RULE_PACKS } from '../../../../src/rules/stop';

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

  it('keeps the ids persisted by sandboxes seeded before the brand rename', () => {
    const seed = buildSeed();
    // A join writes this network next to the stored technician; the Firestore rules require both to match.
    expect(DEMO_TECHNICIAN.networkId).toBe('net_aurel');
    expect(seed.networks?.map(n => n.id)).toContain(DEMO_TECHNICIAN.networkId);
    expect(seed.technicians?.find(t => t.id === DEMO_TECHNICIAN.technicianId)?.networkId).toBe(DEMO_TECHNICIAN.networkId);
    // A resumed sandbox evaluates stop rules under its stored pack id.
    const packIds = seed.devicePacks?.map(p => p.id) ?? [];
    expect(packIds).toContain('pack_aurel_aw');
    for (const id of packIds) expect(STOP_RULE_PACKS.map(p => p.packId)).toContain(id);
  });
});
