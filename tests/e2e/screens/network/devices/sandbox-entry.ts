// Only the Playwright fixture server uses this entry. Production starts at src/main.ts.
// Adds a second partner's visit and a same-serial device in a foreign network to the demo seed.
import { useApp } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildSeed } from '../../../../../src/data/memory/seed';
import networkFixture from '../../../../../contracts/examples/network.json';

const demo = networkFixture.Demo[0];
const seed = buildSeed();
const pump = seed.devices!.find(d => d.id === 'dev_ip_0003')!;
const order = seed.workOrders!.find(w => w.id === 'wo_ip_0003')!;
seed.workOrders!.push(
  { ...order, id: 'wo_ip_seal', reportedSymptom: 'Seal weeping at the shaft', visitIds: ['visit_ip_seal'], claimId: null },
  { ...order, id: 'wo_foreign', networkId: 'net_other', visitIds: ['visit_foreign'], claimId: null, reportedSymptom: 'Foreign network visit' },
);
const seal = {
  id: 'visit_ip_seal', workOrderId: 'wo_ip_seal', technicianId: 'tech_05', sequence: 1, status: 'completed' as const,
  plannedStart: '2026-09-02T08:00:00Z', arrivedAt: '2026-09-02T08:10:00Z', completedAt: '2026-09-02T09:00:00Z',
  outcome: 'fixed' as const, partsUsed: [{ partNumber: 'HX-SEAL-850', qty: 1, from: 'van' as const }], caseIds: [],
};
seed.visits!.push(seal, { ...seal, id: 'visit_foreign', workOrderId: 'wo_foreign', arrivedAt: '2026-10-10T08:00:00Z' });
seed.devices!.push({ ...pump, id: 'dev_foreign', networkId: 'net_other' });

const repo = createMemoryRepository(demo.id, seed);
const membership = await repo.get('memberships', 'uid_owner');
if (!membership) throw new Error('Missing sandbox membership.');
useApp().connect({ uid: 'uid_owner', demoId: demo.id, ownerUid: demo.ownerUid, membership, repo });
await import('../../../../../src/main');
