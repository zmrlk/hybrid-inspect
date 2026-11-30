import { stopView } from '../decision/stopView';
import {
  FunctionCallingMode, getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, InferenceSource,
  ObjectSchema, Schema, type Content, type GenerateContentRequest, type GenerativeModel,
} from 'firebase/ai';
import { pageSpans } from '../../domain/text';
import type { ApprovedPayloadRecord, DevicePack, DocCitation } from '../../domain';
import { sourceRejection } from '../../domain/docs/library';
import type { DeviceProfile } from '../../domain/device-profile';
import type { SourcedReading } from '../../device/import';
import type { SanitizedExport } from '../../device/sanitize/sanitize';
import { CloudError } from '../../lib/cloud/resilience';
import { STOP_RULE_PACKS } from '../../rules/stop';
import { createDecisionModel, decideOnSite, type DecisionInput, type PackDocument } from '../decision/decide';

export interface DiagnosticCard {
  readonly packId: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly serial: string | null;
  readonly readings: readonly Readonly<SourcedReading & { unit: string | null }>[];
}

const prepared = new WeakSet<DiagnosticCard>();
const approvals = new WeakMap<DiagnosticCard, string>();

/**
 * Builds an immutable local preview. Free text, history, site data and unrecognised keys stay on the laptop.
 * The pack is matched by its id and model, never by brand: a sandbox keeps the brand it was seeded with,
 * while the controller reports the brand of the current device profile.
 */
export function buildDiagnosticCard(clean: SanitizedExport, profile: DeviceProfile, pack: DevicePack): DiagnosticCard {
  const { manufacturer, model, firmware, serial } = clean.identify;
  if (profile.status !== 'approved' || !profile.approvedBy || profile.packId !== pack.id ||
      manufacturer !== profile.identify.manufacturer ||
      !pack.models.includes(model) || !profile.identify.models.includes(model) || !profile.identify.firmware.includes(firmware)) {
    throw new Error('The controller does not match the approved device profile and pack.');
  }
  const units = new Map(profile.readings.map(r => [r.key, r.unit]));
  const readings = clean.readings.filter(r =>
    units.has(r.key) && (r.key === 'fault.active' || /^(sensor|counter)\./.test(r.key)),
  ).map(({ key, value, line }) => {
    const valid = key === 'fault.active' ? /^(none|[A-Z]{1,3}-[A-Z0-9]{1,6})$/.test(value)
      : key.startsWith('counter.') ? /^\d{1,9}$/.test(value) : /^-?\d{1,6}(\.\d{1,4})?$/.test(value);
    if (!valid || !Number.isSafeInteger(line) || line < 1 || clean.lines[line - 1] !== `read.${key}=${value}`) {
      throw new Error(`Invalid diagnostic reading at line ${line}.`);
    }
    return Object.freeze({ key, value, line, unit: units.get(key) ?? null });
  });
  if (!readings.some(r => r.key === 'fault.active') || !readings.some(r => r.key === 'counter.dry_run_minutes')) {
    throw new Error('The active fault and dry-run counter are required.');
  }
  const safeSerial = pack.serialPattern && /^[A-Za-z0-9-]{1,40}$/.test(serial) &&
    new RegExp(`^(?:${pack.serialPattern})$`).test(serial) ? serial : null;
  const card = Object.freeze({ packId: pack.id, manufacturer, model, serial: safeSerial, readings: Object.freeze(readings) });
  prepared.add(card);
  return card;
}

/** Call only on the technician's confirmation. A rebuilt or deserialized preview needs its own approval. */
export function approveDiagnosticCard(card: DiagnosticCard): void {
  if (!prepared.has(card)) throw new Error('Review the original diagnostic card first.');
  approvals.set(card, new Date().toISOString());
}

type Context = Pick<DecisionInput, 'pack' | 'actions' | 'documents' | 'technician' | 'stock' | 'now' | 'localStopIds'>;
type CloudModel = Pick<GenerativeModel, 'generateContent'>;
const READ_CARD = 'readApprovedDiagnosticCard';

async function createCloudModel(): Promise<CloudModel> {
  const { getCloudConfig } = await import('../../lib/firebase/remote-config');
  const { cloudModel, escalationEnabled } = await getCloudConfig();
  if (!escalationEnabled) throw new CloudError('disabled');
  // Reuse the decision contract and read-only stock declaration. Only the cloud-only handle generates content.
  const template = await createDecisionModel(cloudModel);
  const schema = template.generationConfig.responseSchema;
  if (!(schema instanceof ObjectSchema)) throw new Error('The catalogue decision schema is unavailable.');
  const { firebaseApp, startAppCheck } = await import('../../lib/firebase/app');
  startAppCheck();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: cloudModel, tools: template.tools,
      generationConfig: { ...template.generationConfig, responseSchema: Schema.object({
        properties: { ...schema.properties, evidenceLine: Schema.integer({ description: 'Source line of the decisive approved controller reading.' }) },
      }) },
    },
  });
}

function verifiedPassage(docs: readonly PackDocument[], page: number | null, quote: string, id?: string | null): DocCitation {
  const matches = docs.flatMap(doc => page && (!id || doc.entry.id === id) && doc.pages?.[page - 1]
    ? pageSpans(doc.pages[page - 1], quote).map(span => ({ docId: doc.entry.id, url: doc.entry.url, pdfPage: page, quote: span, source: 'library' as const }))
    : []);
  if (matches.length !== 1) throw new Error('The diagnostic passage could not be verified on its manufacturer page.');
  return matches[0];
}

/** Uses only approved readings and verified pack PDFs. An unavailable cloud or ungrounded result yields no steps. */
export async function diagnose(card: DiagnosticCard, context: Context, cloudModel = createCloudModel) {
  const approvedAt = approvals.get(card);
  if (!approvedAt) throw new Error('Approve this diagnostic card before cloud diagnosis.');
  const { pack, technician } = context;
  if (pack.id !== card.packId || !pack.models.includes(card.model)) {
    throw new Error('The approved card belongs to a different device pack.');
  }
  // Library documents were stored with the pack, so they carry the pack's brand, not the controller's.
  const target = { manufacturer: pack.manufacturer, model: card.model, networkId: technician.networkId };
  const documents = context.documents.filter(d => d.pdf && d.pages?.length && pack.docIds.includes(d.entry.id) &&
    sourceRejection(d.entry, target) === null);
  if (!documents.length) throw new Error('A verified pack PDF with page text is required.');

  const fault = card.readings.find(r => r.key === 'fault.active')!;
  const dryRun = card.readings.find(r => r.key === 'counter.dry_run_minutes')!;
  const symptom = [`Active fault: ${fault.value}.`, ...(Number(dryRun.value) > 0 ? [`Dry run: ${dryRun.value} min.`] : [])].join(' ');
  const payload: ApprovedPayloadRecord = {
    version: 'device-diagnosis-1', approvedAt, privacyCheck: 'technician_confirmed', site: null, maskCount: 0, imageStored: false,
    // SHA-256 of zero bytes: a controller card has no photo.
    imageSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    card: { equipment: card.model, serialNumber: card.serial, symptom, workDone: null, nextStep: null, severity: null },
    device: { model: card.model, serialNumber: card.serial },
  };

  const retained = stopView({ origin: 'manual', ms: 0, bytesSent: 0, decidedAt: context.now,
    stopRuleIds: context.localStopIds }, { packId: pack.id, packVersion: pack.version, symptom,
    severity: null, errorCodes: [fault.value] }, documents);
  if (retained && context.localStopIds?.length) return {
    kind: 'stop' as const, nextStep: retained.kind, fieldActionId: null, summary: retained.summary,
    steps: [], safetyFirst: [], reading: null, citation: retained.docAnswer.citations[0] ?? null,
    warranty: retained.warranty, stopRuleIds: retained.stopRuleIds, origin: retained.origin, ms: 0, bytesSent: 0,
  };
  const started = performance.now();
  const model = await cloudModel();
  let bytesSent = 0;
  async function send(request: GenerateContentRequest) {
    bytesSent += new TextEncoder().encode(JSON.stringify(request)).length;
    const result = await model.generateContent(request);
    if (result.response.inferenceSource !== InferenceSource.IN_CLOUD) throw new Error('Cloud inference was not confirmed.');
    return result;
  }
  const prompt: Content = { role: 'user', parts: [{ type: 'text', text:
    'Read the approved controller card. Compare the active fault, sensor readings and dry-run minutes with the service manual and warranty terms. Cite the exact page and decisive reading line. Assess only what the readings prove. Use INSUFFICIENT_EVIDENCE when warranty conditions require a missing commissioning or maintenance record; a missing warranty record changes only the warranty status, never the decision kind. Never propose device writes.',
  }] };
  const { response } = await send({
    contents: [prompt], tools: [{ functionDeclarations: [{ name: READ_CARD, description: 'Read the technician-approved diagnostic card with source line numbers.' }] }],
    generationConfig: { temperature: 0 }, toolConfig: { functionCallingConfig: { mode: FunctionCallingMode.ANY, allowedFunctionNames: [READ_CARD] } },
  });
  const calls = response.functionCalls() ?? [];
  const turn = response.candidates?.[0]?.content;
  if (!turn || calls.length !== 1 || calls[0].name !== READ_CARD || Object.keys(calls[0].args ?? {}).length) {
    throw new Error('Expected a read of the approved diagnostic card.');
  }
  const readReply: Content = { role: 'user', parts: [{ type: 'functionResponse', functionResponse: { name: READ_CARD, id: calls[0].id, response: { card } } }] };

  let evidenceLine: unknown;
  const { decision } = await decideOnSite({
    pack, technician, actions: context.actions, documents, library: documents.map(d => d.entry),
    stock: context.stock.filter(s => s.networkId === technician.networkId), now: context.now,
    localStopIds: context.localStopIds, payload, image: null, errorCodes: [fault.value],
    readings: card.readings.filter(r => r.key.startsWith('sensor.')).map(r => ({ key: r.key, value: Number(r.value), unit: r.unit })),
  }, {
    online: () => true, localModel: () => { throw new CloudError('network'); },
    cloudModel: async () => ({ generateContent: async request => {
      if (typeof request !== 'object' || !('contents' in request)) throw new Error('Expected a catalogue decision request.');
      const [first, ...rest] = request.contents;
      // The first catalogue round can require a stock lookup. The final round must return the checked JSON decision.
      const { generationConfig, ...restRequest } = request;
      const result = await send({
        ...restRequest, ...(request.toolConfig ? { generationConfig } : { tools: [] }),
        contents: [prompt, turn, { ...readReply, parts: [...readReply.parts, ...first.parts] }, ...rest],
      });
      try {
        evidenceLine = result.response.functionCalls()?.length ? undefined : JSON.parse(result.response.text())?.evidenceLine;
      } catch {
        evidenceLine = undefined;
      }
      return result;
    } }),
  });

  if (decision.kind === 'escalate' && !decision.stopRuleIds.length && !decision.docAnswer.citations.length) {
    return {
      kind: 'review' as const, nextStep: decision.kind, fieldActionId: null, summary: decision.summary,
      steps: [], safetyFirst: [], reading: null, citation: null, warranty: decision.warranty, stopRuleIds: [],
      origin: decision.origin, ms: Math.round(performance.now() - started), bytesSent,
    };
  }
  const rule = STOP_RULE_PACKS.find(p => p.packId === pack.id && p.packVersion === pack.version)?.rules
    .find(r => decision.stopRuleIds.includes(r.id) && r.decision === decision.kind);
  const action = decision.kind === 'fix_on_site' ? context.actions.find(a => a.id === decision.fieldActionId) : undefined;
  const actionFault = action?.source.quote.trim().match(/^([A-Z]{1,3}-[A-Z0-9]{1,6}):/)?.[1];
  if (actionFault && actionFault !== fault.value) throw new Error('Catalogue action cites a different active fault.');
  const source = action?.source ?? decision.docAnswer.citations[0];
  const citation = rule ? verifiedPassage(documents, rule.source.pdfPage, rule.source.quote)
    : source && verifiedPassage(documents, source.pdfPage, source.quote, source.docId);
  const reading = rule?.when.errorCodes.includes(fault.value) ? fault
    : rule?.when.symptomKeywords.includes('dry run') && Number(dryRun.value) > 0 ? dryRun
    : card.readings.find(r => r.line === evidenceLine);
  if (!reading || !citation) throw new Error('A diagnosis needs an approved reading and a verified passage.');
  return {
    kind: action ? 'action' as const : 'stop' as const, nextStep: decision.kind, fieldActionId: action?.id ?? null,
    summary: action?.title ?? rule?.message ?? 'Stop on-site work and request network review.',
    steps: action ? decision.steps : [], safetyFirst: action ? decision.safetyFirst : [],
    reading, citation, warranty: decision.warranty, stopRuleIds: decision.stopRuleIds,
    origin: decision.origin, ms: Math.round(performance.now() - started), bytesSent,
  };
}
