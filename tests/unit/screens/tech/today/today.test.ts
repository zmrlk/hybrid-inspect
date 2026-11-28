import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAppContext } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import example from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import type { Device, SharedCase, Visit, WorkOrder } from '../../../../../src/domain';
import { expandAccess } from '../../../../../src/domain/access/roles';
import { openDraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';
import { createToday } from '../../../../../src/screens/tech/today/today.svelte';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

const at = (hour: number, minute = 0) => new Date(2026, 10, 30, hour, minute);
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup() {
  const device = example.Device[0] as Device;
  const order = example.WorkOrder[0] as WorkOrder;
  const visit = example.Visit[0] as Visit;
  const repo = createMemoryRepository(crypto.randomUUID(), {
    devices: [device],
    workOrders: [{ ...order, reportedSymptom: 'Annual service due', site: { ...order.site!, addressLine: '20 Example Lane' } }],
    visits: [{ ...visit, id: 'visit_0010', status: 'planned', outcome: null, caseIds: [], plannedStart: at(9).toISOString() }],
  });
  const membership = {
    uid: 'test_owner', ...expandAccess(['tech_owner']), technicianId: 'tech_01', companyId: 'co_tech_01',
    networkId: 'net_tavmelby', grantedBy: null, grantedAt: at(0).toISOString(), joinCode: null,
  };
  const app = createAppContext({ uid: membership.uid, ownerUid: membership.uid, demoId: repo.demoId, membership, repo },
    () => openDraftStore(fakeIndexedDb(), repo.demoId));
  const today = createToday(app);
  return { app, repo, today, close() { repo.close(); app.drafts.close(); } };
}

beforeEach(() => {
  history.replaceState(null, '', '/');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(7));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('joins only assigned visits on the local day and prefers an on-site visit', async () => {
  const { repo, today, close } = setup();
  try {
    const visit = (await repo.get('visits', 'visit_0010'))!;
    await repo.put('visits', { ...visit, plannedStart: at(8).toISOString() });
    await repo.put('visits', { ...visit, id: 'active', plannedStart: at(9).toISOString(), status: 'on_site' });
    await repo.put('visits', { ...visit, id: 'other', technicianId: 'tech_02', plannedStart: at(7).toISOString() });
    await repo.put('visits', { ...visit, id: 'tomorrow', plannedStart: at(24).toISOString() });
    today.load();
    await settled();
    expect(today.visits?.map((row) => row.visit.id)).toEqual([visit.id, 'active']);
    expect(today.nextVisit?.visit.id).toBe('active');
    expect(today.visits?.[0]).toMatchObject({ model: 'AW-9', symptom: 'Annual service due', address: '20 Example Lane, 00-001, Sampleton' });
    expect(today.lastSync).toMatch(/30 Nov.*07:00/);
    vi.setSystemTime(at(7, 4));
    today.refresh();
    today.load();
    await settled();
    expect(today.lastRefresh).toBe('07:04');
    expect(today.lastSync).toMatch(/30 Nov.*07:00/);
  } finally { close(); }
});

it('ignores a cancelled read and removes cached visits after a repository error', async () => {
  const { repo, today, close } = setup();
  try {
    today.load()?.();
    await settled();
    expect(today.visits).toBeUndefined();
    today.load();
    await settled();
    expect(today.visits).toHaveLength(1);
    vi.spyOn(repo, 'list').mockRejectedValueOnce(new Error('Read denied'));
    today.load();
    await settled();
    expect(today.failed).toBe(true);
    expect(today.visits).toBeUndefined();
    today.load();
    await settled();
    expect(today.failed).toBe(false);
    expect(today.visits).toHaveLength(1);
  } finally { close(); }
});

it('opens the latest linked case or the visit id and creates a separate case with capture permission', async () => {
  const { app, today, close } = setup();
  try {
    today.load();
    await settled();
    const row = today.visits![0];
    today.openVisit(row);
    expect(app.activeCaseId).toBe(row.visit.id);
    today.openVisit({ ...row, visit: { ...row.visit, caseIds: ['previous', 'latest'] } });
    expect(app.activeCaseId).toBe('latest');
    expect(location.hash).toBe('#/tech/case');
    const can = vi.spyOn(app.session, 'can').mockReturnValue(false);
    today.newCase();
    expect(app.activeCaseId).toBe('latest');
    can.mockRestore();
    today.newCase();
    expect(app.activeCaseId).toMatch(/^[\da-f-]{36}$/);
    expect(location.hash).toBe('#/tech/capture');
  } finally { close(); }
});


it('keeps the visit usable and hides case details when the linked case belongs to another technician', async () => {
  const { repo, today, close } = setup();
  try {
    const linked = example.SharedCase[0] as SharedCase;
    const visit = (await repo.get('visits', 'visit_0010'))!;
    await repo.put('visits', { ...visit, caseIds: [linked.id] });
    await repo.put('cases', { ...linked, technicianId: 'tech_02', visitId: visit.id });
    today.load();
    await settled();
    expect(today.nextVisit?.sharedCase).toBeNull();
    expect(today.nextVisit?.model).toBe('AW-9');
  } finally { close(); }
});
