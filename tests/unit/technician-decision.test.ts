import { readFileSync } from 'node:fs';
import { it, expect, onTestFinished } from 'vitest';
import { buildExampleSeed } from '../../src/data/memory/seed/records';
import { createMemoryRepository } from '../../src/data/memory/memoryRepository';
import { requestDecision, readStoredView, decisionInput } from '../../src/screens/tech/approve/decision';
import { readCaseDocs } from '../../src/screens/tech/docs/docs';
import { reviewAction } from '../../src/screens/tech/decision/review';
import { restoreDecision } from '../../src/ai/decision/decide';
import { approvalBlock } from '../../src/screens/network/library/library';
import { splitPages } from '../../src/lib/cloud/warranty';
import { type DocLibraryEntry } from '../../src/domain';

const pages = async (entry: DocLibraryEntry) =>
  splitPages(readFileSync('public' + entry.url.replace(/\.pdf$/, '.txt'), 'utf8'));
const seedRepo = () => {
  const seed = buildExampleSeed();
  const repo = createMemoryRepository(crypto.randomUUID(), seed);
  onTestFinished(() => repo.close());
  return { repo, seed };
};

it('Decision honours the same STOP as Docs when a network order reports a hazard', async () => {
  const { repo } = seedRepo();
  const record = (await repo.get('cases', 'case_hp_0001'))!;
  const order = (await repo.get('workOrders', record.workOrderId!))!;
  await repo.put('workOrders', { ...order, reportedSymptom: 'Safety switch bypass' });
  const cleaned = { ...record, decision: null };
  await repo.put('cases', cleaned);
  const app = {
    repo,
    technicianId: record.technicianId,
    activeCaseId: record.id,
    session: { can: () => true, membership: { networkId: order.networkId } },
    drafts: { load: async () => null },
  };
  const docs = await readCaseDocs(app as never, pages);
  const decision = await requestDecision(repo, cleaned, null, true);
  const saved = (await readStoredView(repo, cleaned, decision)).decision;
  const device = (await repo.get('devices', record.deviceId))!;
  const pack = (await repo.get('devicePacks', device.packId))!;
  const technician = (await repo.get('technicians', record.technicianId))!;
  const action = saved.fieldActionId ? await repo.get('fieldActions', saved.fieldActionId) : null;
  const entry = action && (await repo.get('docLibrary', action.source.docId!));
  expect(reviewAction(saved, device, pack, action, technician, entry, '2026-11-29')).not.toBeNull();
  expect(decision).toMatchObject({ kind: 'stop', origin: 'manual', fieldActionId: null });
  expect(docs?.repairBlocked).toBe(true);
  expect(decision.steps).toHaveLength(0);
  expect(saved.steps).toHaveLength(0);
});

it('matches the published HX-450 service case when choosing and reopening a catalogue action', async () => {
  const { repo } = seedRepo();
  const bundle = JSON.parse(readFileSync('public/demo/halvorn/pack.json', 'utf8'));
  const sample = JSON.parse(readFileSync('public/demo/halvorn/cases.json', 'utf8')).find(
    (c: { id: string }) => c.id === 'halvorn-05',
  );
  const device = bundle.Device.find((d: { id: string }) => d.id === sample.deviceId);
  for (const [source, collection] of [
    ['Device', 'devices'],
    ['Technician', 'technicians'],
    ['DevicePack', 'devicePacks'],
    ['DocLibraryEntry', 'docLibrary'],
    ['FieldAction', 'fieldActions'],
    ['PartStock', 'partStock'],
  ] as const) {
    for (const item of bundle[source]) await repo.put(collection, item);
  }
  const record = (await repo.get('cases', 'case_ip_0003'))!;
  const order = (await repo.get('workOrders', record.workOrderId!))!;
  await repo.put('workOrders', { ...order, deviceId: device.id, reportedSymptom: sample.expected.card.symptom });
  const subject = {
    ...record,
    deviceId: device.id,
    decision: null,
    payload: {
      ...record.payload,
      card: sample.expected.card,
      device: { model: device.model, serialNumber: device.serialNumber },
    },
  };
  await repo.put('cases', subject);
  const decision = await requestDecision(repo, subject, null, true);
  const checked = (await readStoredView(repo, subject, decision)).decision;
  const input = await decisionInput(repo, subject, null, false);
  const documents = await Promise.all(
    input.documents.map(async (d) => ({ ...d, pages: await pages(d.entry), pdf: new Blob(['mock PDF']) })),
  );
  const withPages = restoreDecision(checked, { ...input, documents });
  expect(decision).toMatchObject({ kind: 'escalate', fieldActionId: null });
  expect(withPages?.kind).toBe('escalate');
  expect(checked.kind).toBe(sample.expected.decision);
});

it('requires a confirmed source before displaying a repair when the manufacturer revises the cited page', async () => {
  const { repo } = seedRepo();
  const record = (await repo.get('cases', 'case_hp_0001'))!;
  const stored = record.decision!;
  const input = await decisionInput(repo, record, null, false);
  const changed = input.documents.map((d) => ({
    ...d,
    pages: Array.from({ length: d.entry.pages ?? 32 }, () => 'Revision. No procedure on this page.'),
    pdf: new Blob(['revised manual']),
  }));
  const offline = { ...stored, origin: 'on_device' as const, offline: true };
  const result = restoreDecision(offline, { ...input, documents: changed });
  expect(result?.steps ?? []).toHaveLength(0);
});

it('labels a fresh deterministic STOP with the source of the decision shown', async () => {
  const { repo } = seedRepo();
  const record = (await repo.get('cases', 'case_hp_0001'))!;
  const refreshed = {
    ...record,
    payload: { ...record.payload, card: { ...record.payload.card, symptom: 'Safety switch bypass' } },
  };
  const one = await readStoredView(repo, refreshed, record.decision!);
  await one.citations;
  expect(one.decision.kind).toBe('stop');
  expect(one.decision).toMatchObject({ origin: 'manual', ms: 0, bytesSent: 0 });
});

it('requires the network draft source page to exist before catalogue approval', async () => {
  const { seed } = seedRepo();
  const action = seed.fieldActions![0];
  const sourceDoc = seed.docLibrary!.find((d) => d.id === action.source.docId)!;
  const firstPastEnd = sourceDoc.pages! + 1;
  const result = approvalBlock(
    { ...action, status: 'ai_draft', approvedBy: null, source: { ...action.source, pdfPage: firstPastEnd } },
    seed.docLibrary!,
    seed.devicePacks!,
    sourceDoc.networkId,
  );
  expect(result).not.toBeNull();
});
