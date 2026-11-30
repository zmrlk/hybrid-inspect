import { openApprovalSession } from '../../src/screens/tech/approve/session';
import * as customerDirectory from '../../src/screens/tech/customers/directory';
import { readFileSync } from 'node:fs';
import { it, expect, vi, onTestFinished } from 'vitest';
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
  const result = await approvalBlock(
    { ...action, status: 'ai_draft', approvedBy: null, source: { ...action.source, pdfPage: firstPastEnd } },
    seed.docLibrary!,
    seed.devicePacks!,
    sourceDoc.networkId,
  );
  expect(result).not.toBeNull();
});

it('saves a private observation as a STOP on approval and restores it after deleting the draft', async () => {
  const { repo } = seedRepo();
  const base = (await repo.get('cases', 'case_hp_0001'))!;
  const sharedCase = { ...base, id: 'case_approval_test', decision: null,
    payload: { ...base.payload, imageStored: true } };
  const note = 'Safety switch bypass';
  const draft = { ...sharedCase, note, card: sharedCase.payload.card };
  const app = { repo, technicianId: base.technicianId, activeCaseId: sharedCase.id,
    session: { uid: 'local_tech', can: (p: string) => p === 'case.capture',
      membership: { uid: 'local_tech', networkId: 'net_aurel', technicianId: base.technicianId, roleIds: ['tech_owner'] } },
    drafts: { load: async () => draft } };
  vi.stubGlobal('indexedDB', {});
  onTestFinished(() => { vi.unstubAllGlobals(); });
  await openApprovalSession(app as never).save({ sharedCase, image: {
    jpeg: new Uint8Array(readFileSync('src/data/memory/seed/images/C-2284.jpg')),
    sha256: base.payload.imageSha256, width: 480, height: 320,
  } });
  const saved = (await repo.get('cases', sharedCase.id))!;
  expect(saved.payload).toEqual(sharedCase.payload);
  expect(saved.decision?.stopRuleIds).toContain('stop_aw9_safety_bypass');
  const decision = await requestDecision(repo, saved, null, true);
  expect((await readStoredView(repo, saved, decision)).decision).toMatchObject({ kind: 'stop', steps: [], stopRuleIds: ['stop_aw9_safety_bypass'] });
});

it('saves a review instead of refusing approval when conflicting models block repair without a STOP', async () => {
  const { repo } = seedRepo();
  const base = (await repo.get('cases', 'case_hp_0001'))!;
  const sharedCase = { ...base, id: 'case_conflict_test', decision: null, payload: { ...base.payload, imageStored: true } };
  const draft = { ...sharedCase, note: '', card: { ...sharedCase.payload.card, equipment: 'HX-850' } };
  const app = { repo, technicianId: base.technicianId, activeCaseId: sharedCase.id,
    session: { uid: 'local_tech', can: (p: string) => p === 'case.capture',
      membership: { uid: 'local_tech', networkId: 'net_aurel', technicianId: base.technicianId, roleIds: ['tech_owner'] } },
    drafts: { load: async () => draft } };
  vi.stubGlobal('indexedDB', {});
  onTestFinished(() => { vi.unstubAllGlobals(); });
  await openApprovalSession(app as never).save({ sharedCase, image: {
    jpeg: new Uint8Array(readFileSync('src/data/memory/seed/images/C-2284.jpg')),
    sha256: base.payload.imageSha256, width: 480, height: 320,
  } });
  const saved = (await repo.get('cases', sharedCase.id))!;
  expect(saved.decision).toMatchObject({ kind: 'escalate', fieldActionId: null, steps: [], stopRuleIds: [] });
  const decision = await requestDecision(repo, saved, null, true);
  expect(decision).toMatchObject({ fieldActionId: null, steps: [] });
});

it('checks both the registered appliance and the nameplate before proposing a repair', async () => {
  const { repo } = seedRepo();
  const local = { id: 'local_device_aw9', model: 'AW-9', serialNumber: 'AW9-25-1182' };
  const card = { equipment: local.model, serialNumber: local.serialNumber, symptom: 'E51', severity: null };
  const draft = { deviceId: local.id, card, review: { card: { ...card, equipment: 'WV-7' } } };
  const directory = vi.spyOn(customerDirectory, 'loadDirectory').mockResolvedValue({ devices: [{ ...local, warrantyUntil: null }], customers: [] });
  onTestFinished(() => directory.mockRestore());
  const docs = await readCaseDocs({ repo, activeCaseId: 'case_plate', technicianId: 'tech_01',
    session: { can: () => true, membership: { networkId: 'net_aurel' } }, drafts: { load: async () => draft } } as never, pages);
  expect(docs?.conflictingModels).toEqual(['AW-9', 'WV-7']);
  expect(docs?.stops.some(hit => hit.decision === 'stop')).toBe(true);
  expect(docs?.actions).toEqual([]);
});
