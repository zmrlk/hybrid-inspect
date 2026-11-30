import { BroadcastChannel } from 'node:worker_threads';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DomainValidationError, type Message, type WarrantyClaim } from '../../../src/domain';
import { createMemoryRepository, type MemoryRepository } from '../../../src/data/memory/memoryRepository';
import type { AssignmentLocks } from '../../../src/data/memory/visitAssignments';
import { buildExampleSeed } from '../../../src/data/memory/seed';

const open: MemoryRepository[] = [];
const tab = (demoId: string, seed = buildExampleSeed(), locks?: AssignmentLocks | null) => {
  const repo = createMemoryRepository(demoId, seed, locks);
  open.push(repo);
  return repo;
};
afterEach(() => open.splice(0).forEach((r) => r.close()));

// Membership locks are always shared. Journal requests for the demo run in FIFO order.
function assignmentLocks(): AssignmentLocks {
  const members = new Set<{ name: string }>();
  let tail = Promise.resolve();
  return {
    async query() { return { held: [...members] }; },
    request(name, taskOrOptions, sharedTask?: () => void | Promise<void>) {
      if (typeof taskOrOptions === 'function') {
        const done = tail.then(taskOrOptions);
        tail = done.catch(() => {});
        return done;
      }
      const member = { name };
      members.add(member);
      return Promise.resolve().then(sharedTask!).finally(() => members.delete(member));
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 20));

const message = (id: string, caseId: string): Message => ({
  id, caseId, from: { role: 'net_warranty', id: 'net_warranty_01' }, text: 'Please send the nameplate photo.',
  draftOrigin: null, at: '2026-11-28T11:00:00Z', kind: 'info_request',
});

describe('demo seed', () => {
  it('has 5 technicians, 12 visits and 4 device families, all valid', async () => {
    const repo = tab('seed');
    expect(await repo.list('technicians')).toHaveLength(5);
    expect(await repo.list('visits')).toHaveLength(12);
    expect(new Set((await repo.list('devices')).map((d) => d.family)).size).toBe(4);
    expect(await repo.list('visits', { technicianId: 'tech_05' })).toHaveLength(2);
  });

  it('every visit points at an existing work order, device and technician', async () => {
    const repo = tab('seed-refs');
    for (const v of await repo.list('visits')) {
      const wo = await repo.get('workOrders', v.workOrderId);
      expect(wo?.visitIds).toContain(v.id);
      expect(await repo.get('devices', wo!.deviceId)).not.toBeNull();
      expect(await repo.get('technicians', v.technicianId)).not.toBeNull();
    }
  });
});

describe('memory repository', () => {
  it.each(['single tab without Web Locks', 'two tabs with a shared lock'])('commits only one concurrent assignment: %s', async mode => {
    const locks = mode === 'single tab without Web Locks' ? null : assignmentLocks();
    vi.stubGlobal('BroadcastChannel', BroadcastChannel);
    try {
      const seed = buildExampleSeed();
      const order = { ...seed.workOrders![0], id: 'wo_parallel', status: 'open' as const, visitIds: [], assignedTechnicianId: null };
      seed.workOrders!.push(order);
      const demo = crypto.randomUUID();
      const a = tab(demo, seed, locks);
      const b = locks ? tab(demo, seed, locks) : a;
      await a.put('messages', message('msg_ready', 'case_hp_0001'));
      await vi.waitFor(async () => expect(await b.get('messages', 'msg_ready')).not.toBeNull());
      const visit = { ...seed.visits![0], workOrderId: order.id, sequence: 1, status: 'planned' as const, caseIds: [] };
      const results = await Promise.allSettled([
        a.scheduleVisit(order, { ...visit, id: 'visit_a', technicianId: 'tech_01' }, false),
        b.scheduleVisit(order, { ...visit, id: 'visit_b', technicianId: 'tech_02' }, false),
      ]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: new Error('The work order has changed.') });
      const winner = results[0].status === 'fulfilled' ? 'visit_a' : 'visit_b';
      for (const repo of [a, b]) {
        await vi.waitFor(async () => {
          expect((await repo.list('visits', { workOrderId: order.id })).map(v => v.id)).toEqual([winner]);
          expect((await repo.get('workOrders', order.id))?.visitIds).toEqual([winner]);
        });
      }
      a.close();
      b.close();
      const reopened = tab(demo, seed, locks);
      await reopened.scheduleVisit(order, { ...visit, id: 'visit_fresh' }, false);
      expect((await reopened.get('workOrders', order.id))?.visitIds).toEqual(['visit_fresh']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('network answer reaches the technician tab for the same case', async () => {
    const technician = tab('demo-a');
    const network = tab('demo-a');
    const seen: WarrantyClaim['status'][] = [];
    const stop = technician.subscribe('claims', { technicianId: 'tech_03' }, (claims) => seen.push(claims[0].status));
    await tick();

    const claim = (await network.list('claims', { technicianId: 'tech_03' }))[0];
    await network.put('claims', { ...claim, status: 'accepted' });
    await vi.waitFor(() => expect(seen.at(-1)).toBe('accepted'));
    expect(seen[0]).toBe(claim.status);
    expect((await technician.get('claims', claim.id))?.status).toBe('accepted');
    stop();
  });

  it('subscribeDoc follows one case across tabs, including removal', async () => {
    const technician = tab('demo-doc');
    const network = tab('demo-doc');
    const states: (string | null)[] = [];
    technician.subscribeDoc('cases', 'case_hp_0001', (c) => states.push(c?.claimId ?? (c ? 'none' : null)));
    await tick();
    const c = (await network.get('cases', 'case_hp_0001'))!;
    await network.put('cases', { ...c, claimId: 'claim_x' });
    await vi.waitFor(() => expect(states.at(-1)).toBe('claim_x'));
    await network.remove('cases', 'case_hp_0001');
    await vi.waitFor(() => expect(states.at(-1)).toBeNull());
    expect(states[0]).toBe('none');
  });

  it('empty result is delivered as an empty list, then filled by a write', async () => {
    const repo = tab('demo-empty');
    const calls: number[] = [];
    repo.subscribe('messages', { caseId: 'case_es_0002' }, (m) => calls.push(m.length));
    await tick();
    expect(calls).toEqual([0]);
    await repo.put('messages', message('msg_x', 'case_es_0002'));
    await repo.put('messages', message('msg_y', 'case_hp_0001'));
    expect(calls).toEqual([0, 1]);
  });

  it('a removed subscriber is not called again, and unsubscribing twice is harmless', async () => {
    const repo = tab('demo-unsub');
    const onChange = vi.fn();
    const stop = repo.subscribe('messages', {}, onChange);
    await tick();
    stop();
    stop();
    await repo.put('messages', message('msg_z', 'case_es_0002'));
    await tick();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('unsubscribing before the first emission prevents it', async () => {
    const onChange = vi.fn();
    tab('demo-early').subscribe('visits', {}, onChange)();
    await tick();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a change in another sandbox does not notify', async () => {
    const mine = tab('demo-mine');
    const other = tab('demo-other');
    const onChange = vi.fn();
    mine.subscribe('messages', {}, onChange);
    await tick();
    await other.put('messages', message('msg_o', 'case_es_0002'));
    await tick();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(await mine.list('messages')).toHaveLength(1);
  });

  it('a tab opened later adopts the state of the open tab', async () => {
    const first = tab('demo-late');
    await first.put('messages', message('msg_late', 'case_es_0002'));
    const late = tab('demo-late');
    await vi.waitFor(async () => expect(await late.get('messages', 'msg_late')).not.toBeNull());
  });

  it('rejects documents outside the contract and returns copies', async () => {
    const repo = tab('demo-strict');
    const visit = (await repo.get('visits', 'visit_0010'))!;
    await expect(repo.put('visits', { ...visit, note: 'raw note' } as never)).rejects.toBeInstanceOf(DomainValidationError);
    visit.status = 'cancelled';
    expect((await repo.get('visits', 'visit_0010'))?.status).toBe('planned');
  });
});
