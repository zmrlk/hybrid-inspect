import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppContext, localSandbox, type Sandbox } from '../../../src/app/context.svelte';
import { pathFromHash } from '../../../src/app/router';
import { createMemoryRepository } from '../../../src/data/memory/memoryRepository';
import { expandAccess } from '../../../src/domain/access/roles';
import type { ActiveCaseDraft } from '../../../src/domain';
import { openDraftStore } from '../../../src/lib/drafts/activeCaseDraft';
import { fakeIndexedDb } from '../drafts/fakeIndexedDb';

const tick = () => new Promise((r) => setTimeout(r));

function technicianOnly(): Sandbox {
  const membership = {
    uid: 'u_tech', ...expandAccess(['technician']), technicianId: 'tech_02', companyId: 'co_tech_02', networkId: 'net_tavmelby',
    grantedBy: 'u_owner', grantedAt: '2026-11-27T20:00:00Z', joinCode: 'ABCDEFGHJKLM',
  };
  return { uid: 'u_tech', demoId: 'DEMO23456789', ownerUid: 'u_owner', membership, repo: createMemoryRepository('DEMO23456789') };
}

const drafts = () => openDraftStore(fakeIndexedDb(), 'drafts');

beforeEach(() => history.replaceState(null, '', '/'));

describe('app context: session', () => {
  it('rejects a role outside the membership and keeps the current one', () => {
    const app = createAppContext(technicianOnly(), drafts);
    expect(app.session.role.id).toBe('technician');
    expect(app.session.roles.map((r) => r.id)).toEqual(['technician']);
    expect(() => app.session.setRole('net_warehouse')).toThrow(/not granted/);
    expect(app.session.role.id).toBe('technician');
    expect(app.session.can('case.capture')).toBe(true);
    expect(app.session.can('parts.manage')).toBe(false);
    expect(app.technicianId).toBe('tech_02');
    expect(app.session.sides).toEqual(['technician']);
  });

  it('grants only what the active role holds, even when the membership holds more', () => {
    const app = createAppContext(localSandbox(), drafts);
    app.session.setRole('net_warehouse');
    expect(app.session.can('parts.manage')).toBe(true);
    expect(app.session.can('claim.decide')).toBe(false);
    app.session.setRole('tech_owner');
    expect(app.session.can('parts.manage')).toBe(false);
    expect(app.session.can(undefined)).toBe(true);
  });

  it('resets the role when the app connects to another sandbox', () => {
    const app = createAppContext(localSandbox(), drafts);
    app.session.setRole('net_warehouse');
    const next = technicianOnly();
    app.connect(next);
    expect(app.session.uid).toBe('u_tech');
    expect(app.repo).toBe(next.repo);
    expect(app.session.role.id).toBe('technician');
  });

  it('follows the confirmed sync time of the current repository only', async () => {
    // Only Date is faked, so the draft store's timers and the repository's microtasks run as usual.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const app = createAppContext(localSandbox(), drafts);
      expect(app.lastConfirmedSync).toBeNull();
      const next = technicianOnly();
      app.connect(next);
      vi.setSystemTime(new Date('2026-11-28T09:00:00.000Z'));
      await next.repo.put('networks', { id: 'net_sync', name: 'Sync', manufacturer: 'Halvorn', claimDeadlineHours: 24, serviceIntervalMonths: null, packIds: [] });
      expect(app.lastConfirmedSync).toBe('2026-11-28T09:00:00.000Z');
      vi.setSystemTime(new Date('2026-11-28T09:00:05.000Z'));
      await app.repo.remove('networks', 'net_sync');
      expect(app.lastConfirmedSync).toBe('2026-11-28T09:00:05.000Z');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('app context: local sandbox', () => {
  it('marks every seeded AI result as a demo fixture', async () => {
    const { repo } = localSandbox();
    const cases = await repo.list('cases');
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) if (c.decision) expect([c.decision.origin, c.decision.docAnswer.origin]).toEqual(['demo_fixture', 'demo_fixture']);
    for (const a of await repo.list('fieldActions')) expect(a.draftedBy.origin).toBe('demo_fixture');
    expect(JSON.stringify(await repo.list('cases'))).not.toMatch(/"(in_cloud|on_device)"/);
  });
});

describe('app context: active case', () => {
  it('writes a fresh case id into the address when there is none', () => {
    const app = createAppContext(localSandbox(), drafts);
    expect(app.activeCaseId).toMatch(/^[0-9a-f-]{36}$/);
    expect(new URLSearchParams(location.search).get('case')).toBe(app.activeCaseId);
  });

  it('keeps ?case= across hash navigation and switches it with openCase', () => {
    history.replaceState(null, '', '/?case=case_7#/tech/capture');
    const app = createAppContext(localSandbox(), drafts);
    expect(app.activeCaseId).toBe('case_7');
    location.hash = '#/tech/mask';
    expect(new URLSearchParams(location.search).get('case')).toBe('case_7');
    app.openCase('case_8');
    expect(app.activeCaseId).toBe('case_8');
    expect(location.search).toBe('?case=case_8');
    expect(pathFromHash(location.hash)).toBe('/tech/mask');
    expect(() => app.openCase('../x')).toThrow();
  });
});

describe('app context: drafts and pending count', () => {
  const draft = (id: string): ActiveCaseDraft => ({
    id, workOrderId: null, visitId: null, deviceId: null, rawPhoto: null, note: 'Fan noise', masks: [], review: null,
    maskedExport: null, card: { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null },
    site: null, startedAt: '2026-11-27T20:00:00Z', updatedAt: '2026-11-27T20:00:00Z',
  });

  it('counts approved drafts only and follows saves, approvals and removals', async () => {
    const app = createAppContext(localSandbox(), drafts);
    await tick();
    expect(app.pendingCaseCount).toBe(0);
    await app.drafts.save(draft('case_1'));
    await tick();
    expect(app.pendingCaseCount).toBe(0);
    await app.drafts.approve('case_1');
    await tick();
    expect(app.pendingCaseCount).toBe(1);
    await app.drafts.save({ ...draft('case_1'), note: 'Fan noise and leak' });
    await tick();
    expect(app.pendingCaseCount).toBe(0);
    await app.drafts.approve('case_1');
    await tick();
    await app.drafts.remove('case_1');
    await tick();
    expect(app.pendingCaseCount).toBe(0);
  });

  it('reports no data when draft storage is unavailable', async () => {
    const app = createAppContext(localSandbox(), () => Promise.reject(new Error('no IndexedDB')));
    await tick();
    expect(app.pendingCaseCount).toBeNull();
    await expect(app.drafts.load('case_1')).rejects.toThrow('no IndexedDB');
  });
});
