import { locks } from 'node:worker_threads';
import { webcrypto } from 'node:crypto';
import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppSession } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildSeed } from '../../../../../src/data/memory/seed';
import { DEFAULT_ROLES, type RoleId } from '../../../../../src/domain';
import {
  bestTechnician, canPlanVisit, openDispatch, ordersAtSite, slots, validate, type NewOrder,
} from '../../../../../src/screens/network/dispatch/dispatch';
import { readSchedule } from '../../../../../src/screens/tech/today/schedule';
import { filterLibrary, type LibraryView } from '../../../../../src/screens/network/library/library';

const seed = buildSeed();
const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  vi.unstubAllGlobals();
});

async function setup(roleId: RoleId = 'net_coordinator') {
  vi.stubGlobal('navigator', { locks });
  vi.stubGlobal('crypto', webcrypto);
  const repo = createMemoryRepository(crypto.randomUUID(), seed);
  cleanups.push(repo.close);
  const role = DEFAULT_ROLES.find(r => r.id === roleId)!;
  const membership = { uid: 'coord_1', roleIds: [roleId], technicianId: null, networkId: 'net_aurel' };
  const session = { uid: 'coord_1', role, membership, can: p => !p || role.permissions.includes(p) } as AppSession;
  const dispatch = openDispatch({ repo, session });
  cleanups.push(dispatch.dispose);
  await vi.waitFor(() => expect(get(dispatch).ready).toBe(true));
  return { repo, dispatch };
}

const site = { addressLine: '12 Example Lane', postalCode: '00-001', city: 'Sampleton', contactName: '', contactPhone: '', accessNotes: '' };

describe('visits and technicians', () => {
  it('creates an assigned work order whose visit lands on that technician\'s Today', async () => {
    const { repo, dispatch } = await setup();
    const start = new Date();
    start.setHours(15, 0, 0, 0);
    const form: NewOrder = { deviceId: 'dev_hp_0001', site, symptom: 'No hot water', technicianId: 'tech_01', plannedStart: start.toISOString() };
    const id = await dispatch.create(form);

    const order = (await repo.get('workOrders', id))!;
    expect(order).toMatchObject({ status: 'scheduled', assignedTechnicianId: 'tech_01', createdBy: { role: 'net_coordinator', id: 'coord_1' } });
    expect(order.site?.contactName).toBeNull();
    const visit = (await repo.get('visits', order.visitIds[0]!))!;
    expect(visit).toMatchObject({ sequence: 1, status: 'planned', technicianId: 'tech_01' });

    const today = await readSchedule(repo, 'tech_01', start);
    expect(today.find(r => r.visit.id === visit.id)?.symptom).toBe('No hot water');
    expect((await readSchedule(repo, 'tech_02', start)).some(r => r.visit.id === visit.id)).toBe(false);
  });

  it('leaves an order without a technician open and without a visit, then assigns it', async () => {
    const { repo, dispatch } = await setup();
    const id = await dispatch.create({ deviceId: 'dev_hp_0001', site, symptom: 'Noise', technicianId: '', plannedStart: slots(new Date())[0]! });
    expect(await repo.get('workOrders', id)).toMatchObject({ status: 'open', assignedTechnicianId: null, visitIds: [] });
    const row = get(dispatch).rows.find(r => r.order.id === id)!;
    await dispatch.plan(row, 'tech_04', slots(new Date())[0]!);
    expect(await repo.get('workOrders', id)).toMatchObject({ status: 'scheduled', assignedTechnicianId: 'tech_04' });
  });

  it('plans the second visit with the next sequence and refuses while a visit is open', async () => {
    const { repo, dispatch } = await setup();
    const row = get(dispatch).rows.find(r => r.order.status === 'second_visit_needed')!;
    expect(row.last?.status).toBe('planned');
    expect(canPlanVisit(row)).toBe(false);
    await expect(dispatch.plan(row, 'tech_05', slots(new Date())[1]!)).rejects.toThrow();

    await dispatch.cancel(row.last!);
    await vi.waitFor(() => expect(get(dispatch).rows.find(r => r.order.id === row.order.id)!.last?.status).toBe('cancelled'));
    const after = get(dispatch).rows.find(r => r.order.id === row.order.id)!;
    await dispatch.plan(after, 'tech_05', slots(new Date())[1]!);
    const order = (await repo.get('workOrders', row.order.id))!;
    const visits = await Promise.all(order.visitIds.map(v => repo.get('visits', v)));
    expect(visits.map(v => v!.sequence)).toEqual([1, 2, 3]);
    expect(order.status).toBe('scheduled');
  });

  it('a role without planning rights cannot cancel a visit', async () => {
    const { dispatch } = await setup('net_warranty');
    const row = get(dispatch).rows.find(r => r.last?.status === 'planned')!;
    await expect(dispatch.cancel(row.last!)).rejects.toThrow();
  });

  it('validates required fields and picks an authorized technician', () => {
    expect(Object.keys(validate({ deviceId: '', site: { ...site, city: ' ' }, symptom: '', technicianId: '', plannedStart: '' })))
      .toEqual(['device', 'city', 'symptom']);
    const device = seed.devices!.find(d => d.id === 'dev_ip_0003')!;
    const best = bestTechnician(seed.technicians!, seed.visits!, device, '2026-12-01T08:00:00Z', seed.devicePacks!);
    expect(bestTechnician(seed.technicians!, [], device, '2026-12-01T08:00:00Z',
      seed.devicePacks!.map(pack => ({ ...pack, manufacturer: 'Other manufacturer' })))).toBeNull();
    expect(['tech_03', 'tech_05']).toContain(best);
    expect(bestTechnician(seed.technicians!, [], null, '2026-12-01T08:00:00Z', seed.devicePacks!)).toBeNull();
  });

  it('finds earlier orders at the same address regardless of spacing and case', () => {
    const orders = seed.workOrders!;
    const target = orders.find(o => o.site)!;
    const found = ordersAtSite(orders, { ...target.site!, addressLine: target.site!.addressLine.toUpperCase() + ' ' }, null);
    expect(found.map(o => o.id)).toContain(target.id);
    expect(ordersAtSite(orders, target.site, target.id).map(o => o.id)).not.toContain(target.id);
    expect(ordersAtSite(orders, null, null)).toEqual([]);
  });

  it('offers three start times and never one in the past', () => {
    const now = new Date(2026, 10, 29, 16, 20);
    const out = slots(now).map(s => new Date(s));
    expect(out).toHaveLength(3);
    expect(out.every(d => d > now)).toBe(true);
    expect(slots(new Date(2026, 10, 29, 20, 0))).toHaveLength(2);
  });
});

describe('library filter from the address', () => {
  const view: LibraryView = {
    ready: true, docs: seed.docLibrary!, actions: seed.fieldActions!, packs: seed.devicePacks!, proposers: new Map(),
  };
  it('narrows documents and actions to one pack and model', () => {
    const pack = seed.devicePacks![0]!;
    const out = filterLibrary(view, pack.id, pack.models[0]!);
    expect(out.pack?.id).toBe(pack.id);
    expect(out.actions.every(a => a.packId === pack.id)).toBe(true);
    expect(out.docs.length).toBeGreaterThan(0);
    expect(out.docs.length).toBeLessThanOrEqual(view.docs.length);
  });
  it('returns everything without a pack and nothing for an unknown one', () => {
    expect(filterLibrary(view, null, null).docs).toBe(view.docs);
    expect(filterLibrary(view, 'no_such_pack', null)).toEqual({ pack: null, docs: [], actions: [] });
  });
});
