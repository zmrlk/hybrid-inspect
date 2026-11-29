import { runCloud } from '../../lib/cloud/resilience';
import { splitPages } from '../../lib/cloud/warranty';
import type { ApprovedPayloadRecord, DevicePack, DocLibraryEntry, FieldAction, PartStock, Technician } from '../../domain';
import { decideOnSite, defaultDeps, type DecisionDeps, type DecisionInput } from './decide';

// ?offline=1 skips the cloud, so Gemini Nano decides from the saved catalogue.
const offlineRun = new URLSearchParams(location.search).get('offline') === '1';

const NOW = '2026-11-28T10:00:00Z';
const doc: DocLibraryEntry = {
  id: 'doc_halvorn_warranty', networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps', models: ['HX-450', 'HX-850', 'HX-1200'],
  kind: 'warranty_terms', title: 'Halvorn pump warranty terms', url: '/demo/warranty-hx.pdf', language: 'en', version: '2026-01',
  source: 'library', status: 'verified', proposedBy: { role: 'net_knowledge', id: 'net_eng_01', at: NOW },
  verifiedBy: { id: 'net_eng_01', at: NOW }, pages: 4,
};
const pack: DevicePack = {
  id: 'pack_halvorn_hx', family: 'industrial_pump', manufacturer: 'Halvorn Industrial Pumps', models: ['HX-450', 'HX-850', 'HX-1200'],
  serialPattern: '^HX\\d{3,4}-\\d{2}-\\d{4}$', docIds: [doc.id], claimDeadlineHours: 48, serviceIntervalMonths: 12, version: '1',
};
const action: FieldAction = {
  id: 'fa_hx_seal', packId: pack.id, title: 'Replace mechanical seal kit', steps: ['Isolate and drain the pump', 'Replace the seal kit'],
  safety: ['Lock out the motor supply'], requiredQualifications: ['electrical'], minAuthorization: 'service', voidsWarranty: false,
  parts: [{ partNumber: 'HX-SEAL-850', qty: 1 }],
  source: { docId: doc.id, url: doc.url, source: 'library', pdfPage: 1, quote: 'A leaking mechanical seal is a covered defect.' },
  filterBy: { manufacturer: pack.manufacturer, family: 'industrial_pump' }, status: 'approved',
  draftedBy: { origin: 'in_cloud', at: NOW }, approvedBy: { engineerId: 'net_eng_01', at: NOW }, withdrawnReason: null,
};
const technician: Technician = {
  id: 'tech_03', networkId: 'net_aurel', companyId: 'co_tech_03', displayName: 'Cleo M.',
  authorizations: [{ manufacturer: pack.manufacturer, family: 'industrial_pump', level: 'service', validUntil: '2027-12-31', grantedBy: 'net_admin_01' }],
  certifications: [{ kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-E-0001', validUntil: '2030-02-28', verifiedBy: { id: 'net_admin_01', at: NOW } }],
  vanStockId: 'van_tech_03', uids: [],
};
const stock: PartStock[] = [
  { id: 's1', networkId: 'net_aurel', location: 'warehouse', ownerId: 'wh_main', partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', qty: 5, priceEur: 108, fits: ['HX-850'], updatedAt: NOW },
  { id: 's2', networkId: 'net_aurel', location: 'van', ownerId: 'van_tech_03', partNumber: 'HX-SEAL-850', name: 'Mechanical seal kit', qty: 1, priceEur: 108, fits: ['HX-850'], updatedAt: NOW },
];
const payload = (symptom: string, serial: string | null): ApprovedPayloadRecord => ({
  version: 'probe', imageSha256: '0'.repeat(64), approvedAt: NOW, privacyCheck: 'model_clean', imageStored: false, maskCount: 0, site: null,
  card: { equipment: 'Halvorn Industrial Pumps HX-850', serialNumber: serial, symptom, workDone: null, nextStep: null, severity: 'MEDIUM' },
  device: { model: 'HX-850', serialNumber: serial },
});
const CASES = [
  { id: 'correct', payload: payload('Mechanical seal leaking at the shaft, water under the pump', 'HX850-26-0186') },
  { id: 'boundary', payload: payload('Impeller noise, nameplate unreadable', null) },
];

document.getElementById('run')!.addEventListener('click', async () => {
  const out = document.getElementById('result')!;
  if (offlineRun) {
    const { prepareLocalModel } = await import('../../lib/ai/local');
    await prepareLocalModel(() => {});
  }
  const [pdf, text] = await Promise.all([
    fetch('/demo/warranty-hx.pdf').then((r) => r.blob()),
    fetch('/demo/warranty-hx.txt').then((r) => r.text()),
  ]);
  const rows = [];
  for (const c of CASES) {
    for (let run = 1; run <= 2; run++) {
      const input: DecisionInput = {
        payload: c.payload, image: null, pack, actions: [action], library: [doc],
        documents: [{ entry: doc, pdf, pages: splitPages(text) }], technician, stock, now: NOW, stopRulePacks: [{ packId: pack.id, packVersion: pack.version, rules: [] }],
      };
      let modelCalls = 0;
      const deps: DecisionDeps = {
        ...defaultDeps,
        online: () => !offlineRun,
        cloudModel: async () => {
          const model = await defaultDeps.cloudModel();
          return { generateContent: (r: Parameters<typeof model.generateContent>[0]) => { modelCalls++; return model.generateContent(r); } };
        },
      };
      const started = performance.now();
      try {
        const { decision, offline } = await (offlineRun ? decideOnSite(input, deps) : runCloud(() => decideOnSite(input, deps)));
        rows.push({
          case: c.id, run, valid: true, offline, cloudRounds: modelCalls, origin: decision.origin, ms: decision.ms, bytesSent: decision.bytesSent,
          kind: decision.kind, fieldActionId: decision.fieldActionId, steps: decision.steps.length,
          citations: decision.docAnswer.citations.map((x) => ({ page: x.pdfPage, quote: x.quote })),
          warranty: { status: decision.warranty.status, page: decision.warranty.pdfPage }, parts: decision.partsAvailability,
          missingEvidence: decision.missingEvidence, summary: decision.summary,
        });
      } catch (e) {
        rows.push({ case: c.id, run, valid: false, ms: Math.round(performance.now() - started), error: String(e), cause: String((e as { cause?: unknown }).cause ?? '') });
      }
    }
  }
  out.textContent = JSON.stringify(rows, null, 1);
  out.dataset.state = 'done';
});
