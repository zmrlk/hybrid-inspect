import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppContext, type Sandbox } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import type { DevicePack, Device, PartStock, SharedCase, Visit, WorkOrder } from '../../../../../src/domain';
import { DEFAULT_ROLES } from '../../../../../src/domain/permissions';
import example from '../../../../../contracts/examples/case-2-espresso-fix-on-site.json';
import { openDraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';
import { createVisitFlow } from '../../../../../src/screens/tech/close/flow.svelte';
import { loadVisit } from '../../../../../src/screens/tech/close/visit';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

async function setup() {
  // The case is built from the contract example only, so demo seed changes cannot move it.
  const records = structuredClone(example) as unknown as { SharedCase: SharedCase[]; Visit: Visit[]; WorkOrder: WorkOrder[];
    Device: Device[]; DevicePack: DevicePack[]; PartStock: PartStock[] };
  const [shared] = records.SharedCase;
  const visit = { ...records.Visit[0], status: 'on_site', outcome: null, completedAt: null, partsUsed: [] } as Visit;
  const order = { ...records.WorkOrder[0], status: 'in_progress' } as WorkOrder;
  const stock = { ...records.PartStock[0], qty: 2 };
  const seed = { roles: [...DEFAULT_ROLES], cases: [shared], visits: [visit], workOrders: [order],
    devices: records.Device, devicePacks: records.DevicePack, partStock: [stock] };
  const repo = createMemoryRepository('close-test', seed);
  const local: Sandbox = { uid: 'uid_tech', demoId: repo.demoId, ownerUid: 'owner', repo,
    membership: { uid: 'uid_tech', sides: ['technician'], roleIds: ['technician'], permissions: ['case.capture', 'case.read_own', 'claim.submit', 'parts.read'],
      technicianId: visit.technicianId, companyId: 'co_tech_02', networkId: order.networkId,
      grantedBy: null, grantedAt: shared.createdAt, joinCode: null } };
  const drafts = await openDraftStore(fakeIndexedDb(), 'close-drafts');
  const { session } = createAppContext(local, async () => drafts);
  const data = await loadVisit(repo, shared.id, visit.technicianId, order.networkId);
  if (!data) throw new Error('Incomplete espresso fixture');
  return { flow: createVisitFlow(data, repo, session, drafts), repo, drafts, visit, order, stock, shared,
    close: () => { repo.close(); drafts.close(); } };
}

describe('visit closure', () => {
  let env: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => { env = await setup(); });
  afterEach(() => { env.close(); });

  it('suggests the decision part for a fixed outcome and drops it for a follow-up', () => {
    const { flow, stock } = env;
    flow.chooseOutcome('fixed');
    expect(flow.form.quantities).toEqual({ [stock.id]: 1 });
    flow.chooseOutcome('parts_needed');
    expect(flow.form.quantities).toEqual({});
  });

  it('charges the gasket once even on a simultaneous save and a subsequent repository retry', async () => {
    const { flow, repo, stock, visit, order } = env;
    flow.form.outcome = 'fixed';
    flow.form.quantities[stock.id] = 1;
    await Promise.all([flow.save(), flow.save()]);
    expect(flow.error).toBe('');
    expect(flow.completed).toBe(true);
    const used = [{ partNumber: stock.partNumber, qty: 1, from: 'van' as const }];
    expect(await repo.closeVisit({ visitId: visit.id, outcome: 'fixed', partsUsed: used, workOrderUpdate: { status: 'resolved' } })).toBe(false);
    expect(await repo.get('visits', visit.id)).toMatchObject({ partsUsed: used, outcome: 'fixed' });
    expect(await repo.get('workOrders', order.id)).toMatchObject({ status: 'resolved' });
    expect((await repo.get('partStock', stock.id))?.qty).toBe(1);
  });

  it('keeps a discarded part missing and requires a separate confirmation to send', async () => {
    const { flow, repo } = env;
    flow.form.withClaim = true;
    flow.form.disposition = 'discarded';
    flow.form.outcome = 'parts_needed';
    await flow.save();
    expect(flow.claim?.status).toBe('draft');
    expect(flow.claim?.evidence.failed_part_kept.note).toBe('Failed part discarded.');
    expect(flow.claim?.check?.missing).toContain('failed_part_kept');
    expect(flow.data.order.status).toBe('second_visit_needed');
    await flow.submit();
    expect((await repo.get('claims', flow.claim!.id))?.status).toBe('draft');
    flow.form.consent = true;
    await flow.submit();
    expect(flow.claim?.status).toBe('submitted');
    expect(flow.claim?.history.filter((h) => h.status === 'submitted')).toHaveLength(1);
  });

  it('invalidates consent while editing a draft and rejects a claim changed since review', async () => {
    const { flow, repo } = env;
    flow.form.withClaim = true;
    flow.form.outcome = 'fixed';
    await flow.save();
    flow.form.consent = true;
    flow.editEvidence();
    expect(flow.form.consent).toBe(false);
    flow.form.disposition = 'van';
    await flow.saveEvidence();
    expect(flow.error).toMatch(/number/);
    flow.form.partNumber = 'BRV-GSK-58';
    await flow.saveEvidence();
    const claim = flow.claim!;
    expect(claim.failedPartKept?.keptAt).toBe('van');
    expect(claim.check?.missing).not.toContain('failed_part_kept');
    await repo.put('claims', { ...claim, reportedAt: null });
    flow.form.consent = true;
    await flow.submit();
    expect(flow.error).toMatch(/changed/);
    expect(flow.form.consent).toBe(false);
    expect((await repo.get('claims', claim.id))?.status).toBe('draft');
  });

  it('keeps the visit open when the outcome is missing or van stock has run out', async () => {
    const { flow, repo, stock, visit } = env;
    await flow.save();
    expect(flow.error).toMatch(/outcome/);
    await repo.put('partStock', { ...stock, qty: 0 });
    flow.form.quantities[stock.id] = 1;
    flow.form.outcome = 'fixed';
    await flow.save();
    expect(flow.error).toMatch(/van stock/);
    expect((await repo.get('visits', visit.id))?.status).toBe('on_site');
  });
});
