import { expect, it } from 'vitest';
import { cardPartCode, deviceParts, sortedOffers } from '../../../src/screens/tech/local-parts/catalog';
import { recordOrder } from '../../../src/screens/tech/local-parts/order';
import { loadDemoVisit, markPaid } from '../../../src/screens/tech/job/jobs';
import { buildExampleSeed } from '../../../src/data/memory/seed/records';
import { createMemoryRepository } from '../../../src/data/memory/memoryRepository';
import { updateDirectory, loadDirectory } from '../../../src/screens/tech/customers/directory';
import { fakeIndexedDb } from '../drafts/fakeIndexedDb';

it('matches the washer pump and ranks copies of its offers', () => {
  const parts = deviceParts('Velqorvex WV-7');
  const pump = parts.find(p => p.actions.includes('Replace drain pump'))!;
  expect(pump.code).toBe('WV7-DP-01');
  const card = { nextStep: 'Replace drain pump', workDone: null, symptom: null };
  expect(cardPartCode(parts, card)).toBe(pump.code);
  expect(cardPartCode(parts, { ...card, nextStep: 'Fit WV7-CB-01.' })).toBe('WV7-CB-01');
  expect(cardPartCode(parts, { ...card, workDone: 'Inspected WV7-CB-01.' })).toBe('');
  expect(deviceParts('WV-70')).toEqual([]);
  expect(deviceParts('HX-1200 Mk II')).toEqual([]);
  expect(deviceParts('AW-9').some(p => p.code === pump.code)).toBe(false);
  expect(sortedOffers(pump.offers, 'distance').map(o => o.km)).toEqual([1.4, 3.2, 6.8]);
  expect(sortedOffers(pump.offers, 'availability').map(o => o.km)).toEqual([3.2, 6.8, 1.4]);
});

it('keeps the same warranty decision before and after recording an order and closing the visit', async () => {
  const now = new Date('2026-11-28T10:00:00Z');
  const seed = buildExampleSeed();
  const shared = seed.cases![0];
  const repo = createMemoryRepository('local', seed);
  const context = { repo, technicianId: 'tech_01', session: { demoId: 'local', uid: 'local_owner', can: () => true } };
  const db = fakeIndexedDb();
  const warranty = async () => (await repo.get('cases', shared.id))?.decision?.warranty;
  const before = await warranty();
  expect(before?.status).toBe('COVERED');
  const directory = await updateDirectory(context, d => loadDemoVisit(d, { job: 'visit1', case: shared.id }, now), db);
  const part = deviceParts(directory.jobs![0].device)[0];
  const offer = sortedOffers(part.offers, 'availability')[0];
  const order = { code: part.code, shop: offer.shop, pln: offer.pln };
  const recorded = await updateDirectory(context, d => recordOrder(d, 'visit1', order, now), db);
  expect(recordOrder(recorded, 'visit1', order, now)).toBe(recorded);
  await updateDirectory(context, d => markPaid(d, 'visit1', 'cash', 20, now), db);
  const paid = await loadDirectory(context, db);
  expect(paid.jobs![0].localOrders).toEqual([order]);
  const customer = paid.customers.find(c => c.id === paid.jobs![0].customerId)!;
  expect(customer.history).toHaveLength(1);
  expect(customer.history[0].summary).toContain(order.code);
  expect(await warranty()).toEqual(before);
});
