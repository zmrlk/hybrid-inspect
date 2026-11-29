import { readFileSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { buildExampleSeed } from '../../../../../src/data/memory/seed/records';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import type { AppContext } from '../../../../../src/app/context.svelte';
import type { DocLibraryEntry } from '../../../../../src/domain';
import { splitPages } from '../../../../../src/lib/cloud/warranty';
import { readCaseDocs } from '../../../../../src/screens/tech/docs/docs';
import Identify from '../../../../../src/screens/tech/check/Identify.svelte';
// @ts-expect-error jsdom needs the client runtime to mount Svelte components.
import * as runtime from '../../../../../node_modules/svelte/src/index-client.js';

const loadPages = async (entry: DocLibraryEntry) => splitPages(readFileSync('public' + entry.url.replace(/\.pdf$/, '.txt'), 'utf8'));

function draftVisit(symptom: string, deviceId = 'dev_hp_0001', severity: 'HIGH' | 'LOW' = 'HIGH') {
  const seed = buildExampleSeed();
  const repo = createMemoryRepository(crypto.randomUUID(), seed);
  onTestFinished(() => repo.close());
  const order = seed.workOrders!.find(o => o.deviceId === deviceId && o.assignedTechnicianId && o.visitIds.length)!;
  const card = { equipment: 'AW-9', symptom, severity, workDone: null, nextStep: null, serialNumber: null };
  const draft = { visitId: order.visitIds[0], workOrderId: order.id, deviceId: order.deviceId, card };
  const app = { repo, activeCaseId: 'local_draft', technicianId: order.assignedTechnicianId,
    session: { membership: { networkId: order.networkId } }, drafts: { load: async () => draft } } as unknown as AppContext;
  return { app, repo, seed, card, draft };
}

it('applies the bundled safety bypass rule to the draft before approval', async () => {
  const { app } = draftVisit('E-HP and safety switch bypass');
  const docs = await readCaseDocs(app, loadPages);
  expect(docs).toMatchObject({ symptom: 'E-HP and safety switch bypass', repairBlocked: true, actions: [], checks: [] });
  expect(docs?.stops.map(hit => hit.ruleId)).toContain('stop_aw9_safety_bypass');
});

it.each([['HIGH', true], ['LOW', false]] as const)('uses the draft severity %s for a conditional stop', async (severity, blocked) => {
  const { app } = draftVisit('Scorch marks on the impeller', 'dev_ip_0003', severity);
  expect((await readCaseDocs(app, loadPages))?.repairBlocked).toBe(blocked);
});

it('keeps a STOP when its source cannot load and withholds the citation', async () => {
  const { app } = draftVisit('Safety switch bypass');
  const docs = await readCaseDocs(app, async () => { throw new Error('offline'); });
  expect(docs?.stops).toContainEqual(expect.objectContaining({ ruleId: 'stop_aw9_safety_bypass', citation: null }));
  expect(docs?.actions).toEqual([]);
});

it('rejects an action on page 900 even if its quote occurs in the pack', async () => {
  const { app, repo } = draftVisit('E-HP');
  const action = (await repo.get('fieldActions', 'fa_aw9_clean_hx'))!;
  expect((await readCaseDocs(app, loadPages))?.actions.map(a => a.id)).toContain(action.id);
  await repo.put('fieldActions', { ...action, source: { ...action.source, pdfPage: 900 } });
  const docs = await readCaseDocs(app, loadPages);
  expect(docs?.repairBlocked).toBe(false);
  expect(docs?.actions.map(a => a.id)).not.toContain(action.id);
  expect(docs?.checks.some(c => c.key.startsWith(action.id))).toBe(false);
});

it('opens checks from a recognized local card without a network visit or serial', async () => {
  const { app, repo, draft } = draftVisit('E-HP');
  Object.assign(draft, { deviceId: null, workOrderId: null, visitId: null });
  draft.card.equipment = 'aw9';
  const read = vi.spyOn(repo, 'list');
  const docs = await readCaseDocs(app, loadPages);
  expect(docs).toMatchObject({ visit: null, model: 'AW-9', pack: { id: 'pack_aurel_aw' }, repairBlocked: false });
  expect(docs?.checks.map(check => check.source.pdfPage)).toContain(14);
  expect(read.mock.calls.some(([collection]) => collection === 'visits')).toBe(false);
  draft.card.symptom = 'E-HP with bypassed safety switch';
  expect(await readCaseDocs(app, loadPages)).toMatchObject({ repairBlocked: true, checks: [], actions: [] });
});

it('does not reinterpret a broken visit assignment as a local case', async () => {
  const { app, draft } = draftVisit('E-HP');
  draft.visitId = 'missing';
  expect(await readCaseDocs(app, loadPages)).toBeNull();
});

it('hides the code match, selected repair and manual choice on the Identify screen during a stop', async () => {
  const { seed, card } = draftVisit('E-HP, safety switch bypass');
  const action = seed.fieldActions!.find(a => a.id === 'fa_aw9_clean_hx')!;
  const target = document.createElement('div');
  const { mount, unmount, flushSync } = runtime as typeof import('svelte');
  const component = mount(Identify, { target, props: {
    card: { ...card, nextStep: action.title }, actions: [action], packs: seed.devicePacks!, photo: null,
    errorCode: 'E-HP', model: 'unavailable', busy: false, onsave: vi.fn(), onedit: vi.fn(),
  } });
  try {
    flushSync();
    expect(target.textContent).toContain('Switch off the unit and the main breaker');
    expect(target.textContent).not.toContain(action.title);
    expect(target.querySelector('input[type=radio]')).toBeNull();
    expect(target.textContent).not.toMatch(/Use this fault|Pick another fault/);
  } finally {
    await unmount(component);
  }
});
