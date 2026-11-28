import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../../../src/data/memory/seed';
import { DEFAULT_ROLES, type Device, type Visit, type WorkOrder } from '../../../../../src/domain';
import { day, deviceOfCase, findDevices, loadDeviceRecord } from '../../../../../src/screens/network/devices/deviceRecord';

const closers: (() => void)[] = [];
afterEach(() => { while (closers.length) closers.pop()!(); });

const warranty = DEFAULT_ROLES.find(r => r.id === 'net_warranty')!;
const viewer = { networkId: 'net_tavmelby', permissions: warranty.permissions, technicianId: null };

function setup() {
  const seed = buildExampleSeed();
  const pump = seed.devices!.find(d => d.id === 'dev_ip_0003')!;
  const order = seed.workOrders!.find(w => w.id === 'wo_ip_0003')!;
  const earlier: WorkOrder = { ...order, id: 'wo_ip_seal', reportedSymptom: 'Seal weeping at the shaft', visitIds: ['visit_ip_seal'], claimId: null };
  const seal: Visit = {
    id: 'visit_ip_seal', workOrderId: earlier.id, technicianId: 'tech_05', sequence: 1, status: 'completed',
    plannedStart: '2026-09-02T08:00:00Z', arrivedAt: '2026-09-02T08:10:00Z', completedAt: '2026-09-02T09:00:00Z',
    outcome: 'fixed', partsUsed: [{ partNumber: 'HX-SEAL-850', qty: 1, from: 'van' }], caseIds: [],
  };
  const foreign: Device = { ...pump, id: 'dev_foreign', networkId: 'net_other' };
  const foreignOrder: WorkOrder = { ...earlier, id: 'wo_foreign', networkId: 'net_other', deviceId: pump.id, visitIds: ['visit_foreign'] };
  const foreignVisit: Visit = { ...seal, id: 'visit_foreign', workOrderId: foreignOrder.id, arrivedAt: '2026-10-10T08:00:00Z' };
  seed.devices!.push(foreign);
  seed.workOrders!.push(earlier, foreignOrder);
  seed.visits!.push(seal, foreignVisit);
  const repo = createMemoryRepository(crypto.randomUUID(), seed);
  closers.push(repo.close);
  return repo;
}

describe('device record', () => {
  it('lists visits of two partners newest first with the source case, and warehouse parts only with parts.read', async () => {
    const repo = setup();
    const record = (await loadDeviceRecord(repo, viewer, 'dev_ip_0003'))!;
    expect(record.history.map(r => [day(r.at), r.who, r.status, r.caseLabel])).toEqual([
      ['28 Nov 2026', 'CM Pump Works', 'STOP', 'C-2291'],
      ['02 Sep 2026', 'BL Espresso Care', 'Fixed', null],
      ['02 Feb 2026', 'Commissioned', 'OK', null],
    ]);
    expect(record.history[0].text).toContain('HX-IMP-850 shipped');
    expect(record.history[1].text).toContain('HX-SEAL-850 used');
    expect(record.stock).toEqual([]);
    const warehouse = { ...viewer, permissions: DEFAULT_ROLES.find(r => r.id === 'net_warehouse')!.permissions };
    expect((await loadDeviceRecord(repo, warehouse, 'dev_ip_0003'))!.stock.map(s => s.partNumber)).toEqual(['HX-IMP-850']);
    expect(record.pack?.version).toBe('1');
  });

  it('never adds a foreign network device or visit with the same serial number', async () => {
    const repo = setup();
    expect(await loadDeviceRecord(repo, viewer, 'dev_foreign')).toBeNull();
    expect((await findDevices(repo, 'net_tavmelby', ' hx850-26-0186 ')).map(d => d.id)).toEqual(['dev_ip_0003']);
    const record = (await loadDeviceRecord(repo, viewer, 'dev_ip_0003'))!;
    expect(record.history.some(r => r.id === 'visit_foreign')).toBe(false);
  });

  it('shows an empty history for a device never serviced and nothing without network access', async () => {
    const repo = setup();
    const planned = (await findDevices(repo, 'net_tavmelby', 'AW9-26-0003'))[0];
    expect((await loadDeviceRecord(repo, viewer, planned.id))!.history).toEqual([]);
    const outsider = { ...viewer, permissions: [] };
    expect((await loadDeviceRecord(repo, outsider, 'dev_ip_0003'))!.history).toEqual([]);
    expect(await findDevices(repo, 'net_tavmelby', '   ')).toEqual([]);
  });

  it('shows the approved case of a visit still under way and hides it from another technician', async () => {
    const repo = setup();
    const visit = (await repo.get('visits', 'visit_ip_0003'))!;
    await repo.put('visits', { ...visit, status: 'on_site', completedAt: null, outcome: null });
    const rows = (await loadDeviceRecord(repo, viewer, 'dev_ip_0003'))!.history;
    expect(rows[0]).toMatchObject({ id: 'visit_ip_0003', status: 'STOP', caseLabel: 'C-2291' });
    const technician = { networkId: 'net_tavmelby', permissions: ['case.read_own' as const], technicianId: 'tech_05' };
    expect((await loadDeviceRecord(repo, technician, 'dev_ip_0003'))!.history.map(r => r.id)).not.toContain('visit_ip_0003');
  });

  it('resolves the device from an approved case only', async () => {
    const repo = setup();
    expect(await deviceOfCase(repo, 'case_ip_0003')).toBe('dev_ip_0003');
    expect(await deviceOfCase(repo, 'missing')).toBeNull();
  });
});
