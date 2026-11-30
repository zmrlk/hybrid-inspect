import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json';
import { parse, SharedCaseSpec, VisitSpec } from '../../../../../src/domain';
import { localSandbox, createAppContext } from '../../../../../src/app/context.svelte';
import { recordVisitOutcome, requestDecisionReview } from '../../../../../src/screens/tech/decision/actions';
import { reviewAction } from '../../../../../src/screens/tech/decision/review';

async function setup() {
  const sandbox = localSandbox();
  const { session } = createAppContext(sandbox);
  const repo = sandbox.repo;
  const record = parse(SharedCaseSpec, fixture.SharedCase[0]);
  await repo.put('cases', record);
  await repo.put('visits', parse(VisitSpec, fixture.Visit[0]));
  const decision = record.decision!;
  return { repo, session, record, decision };
}
afterEach(() => vi.restoreAllMocks());

it('requires a matching verified manual and a current technician qualification', async () => {
  const { repo, record, decision } = await setup();
  const device = (await repo.get('devices', record.deviceId))!;
  const pack = await repo.get('devicePacks', device.packId);
  const action = (await repo.get('fieldActions', decision.fieldActionId!))!;
  const doc = (await repo.get('docLibrary', action.source.docId!))!;
  const tech = (await repo.get('technicians', record.technicianId))!;
  expect(reviewAction(decision, device, pack, action, tech, doc, '2026-11-28')).toBeNull();
  expect(reviewAction(decision, device, pack, action, tech, { ...doc, status: 'retired' }, '2026-11-28')).toMatch(/citation/);
  expect(reviewAction(decision, device, pack, action, tech, doc, '2040-01-01')).toMatch(/expired/);
});

it('sends the reason for a stop with its case and refuses another technician’s case', async () => {
  const { repo, session, record, decision } = await setup();
  const stop = { ...decision, kind: 'stop' as const, summary: 'Keep the pump isolated.' };
  await requestDecisionReview(repo, session, record, stop);
  expect(await repo.list('messages', { caseId: record.id })).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'info_request', text: expect.stringContaining(stop.summary) }),
  ]));
  const put = vi.spyOn(repo, 'put');
  await expect(requestDecisionReview(repo, session, { ...record, technicianId: 'other' }, stop)).rejects.toThrow(/Access denied/);
  expect(put).not.toHaveBeenCalled();
});

it('records an outcome only for the same open visit and a role that can capture', async () => {
  const { repo, session, record } = await setup();
  const visit = (await repo.get('visits', record.visitId!))!;
  expect(await recordVisitOutcome(repo, session, record, 'parts_needed')).toBe(false);
  await repo.put('visits', { ...visit, status: 'on_site', outcome: null, completedAt: null });
  expect(await recordVisitOutcome(repo, session, { ...record, workOrderId: 'other' }, 'parts_needed')).toBe(false);
  expect(await recordVisitOutcome(repo, session, record, 'parts_needed')).toBe(true);
  session.setRole('net_warehouse');
  expect(await recordVisitOutcome(repo, session, record, 'fixed')).toBe(false);
  expect((await repo.get('visits', record.visitId!))?.outcome).toBe('parts_needed');
});
