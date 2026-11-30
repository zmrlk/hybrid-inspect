/**
 * Device history for one device inside one service network: a chronology built in code from
 * approved shared records, and a short summary whose every line points back to those events.
 */
import { InferenceMode, getAI, getGenerativeModel, GoogleAIBackend, type GenerativeModel } from 'firebase/ai';
import type { Device, Membership, SharedCase, Visit, WorkOrder } from '../../domain';
import type { AiRun } from '../../lib/contracts';
import { InvalidModelOutputError } from '../../lib/contracts.validate';
import { CREATE_OPTIONS } from '../../lib/ai/onDevice';

export const DEFAULT_HISTORY_CLOUD_MODEL = 'gemini-3.5-flash-lite';

export type HistoryEventKind = 'commissioning' | 'service' | 'repair' | 'visit' | 'decision';

/** `at` is an ISO day or ISO timestamp; the ids are links to the record the event comes from. */
export interface HistoryEvent {
  ref: string;
  at: string;
  kind: HistoryEventKind;
  text: string;
  workOrderId: string | null;
  visitId: string | null;
  caseId: string | null;
}

export interface DeviceHistorySource {
  device: Device | null;
  workOrders: readonly WorkOrder[];
  visits: readonly Visit[];
  cases: readonly SharedCase[];
}

export type HistoryViewer = Pick<Membership, 'networkId' | 'permissions' | 'technicianId'>;

export interface SummaryLine { text: string; events: HistoryEvent[] }
export interface DeviceHistorySummary { lines: SummaryLine[] }

// Events on the same instant keep the order of the work: a visit before the decision made during it.
const KIND_ORDER: Record<HistoryEventKind, number> = { commissioning: 0, service: 1, repair: 2, visit: 3, decision: 4 };

/**
 * Approved events about `source.device`, oldest first, limited to what `viewer` may read:
 * the whole network with `case.read_network`, only the viewer's own visits and cases with
 * `case.read_own`, nothing otherwise. Records of another network are dropped even when they
 * carry the same device id or serial number.
 */
export function deviceChronology(source: DeviceHistorySource, viewer: HistoryViewer): HistoryEvent[] {
  const device = source.device;
  if (!device || device.networkId !== viewer.networkId) return [];
  const wholeNetwork = viewer.permissions.includes('case.read_network');
  if (!wholeNetwork && !(viewer.permissions.includes('case.read_own') && viewer.technicianId)) return [];
  const visible = (technicianId: string) => wholeNetwork || technicianId === viewer.technicianId;

  const orders = new Map(
    source.workOrders.filter((w) => w.networkId === device.networkId && w.deviceId === device.id).map((w) => [w.id, w]),
  );
  const visits = source.visits.filter((v) => orders.has(v.workOrderId) && v.status === 'completed' && visible(v.technicianId));
  const sequenceOf = new Map(visits.map((v) => [v.id, v.sequence]));

  const events: Omit<HistoryEvent, 'ref'>[] = [];
  // Entries tied to a visit are covered by the visit itself and its access check.
  for (const entry of device.serviceHistory) {
    if (entry.visitId === null) {
      events.push({ at: entry.date, kind: entry.kind, text: `${entry.kind} of ${device.model}`, workOrderId: null, visitId: null, caseId: null });
    }
  }
  for (const v of visits) {
    const order = orders.get(v.workOrderId)!;
    const parts = v.partsUsed.map((p) => `${p.qty}x ${p.partNumber}`).join(', ');
    events.push({
      at: v.arrivedAt ?? v.completedAt ?? v.plannedStart, kind: 'visit',
      text: `Visit ${v.sequence} for "${order.reportedSymptom}", outcome ${v.outcome ?? 'not recorded'}${parts ? `, parts used ${parts}` : ''}`,
      workOrderId: order.id, visitId: v.id, caseId: null,
    });
  }
  for (const c of source.cases) {
    if (!c.visitId || !c.workOrderId || !c.decision || c.deviceId !== device.id || !orders.has(c.workOrderId) || !sequenceOf.has(c.visitId)) continue;
    const work = c.payload.card.workDone ? ` Work done: ${c.payload.card.workDone}.` : '';
    events.push({
      at: c.decision.decidedAt, kind: 'decision', text: `Decision ${c.decision.kind}: ${c.decision.summary}.${work}`,
      workOrderId: c.workOrderId, visitId: c.visitId, caseId: c.id,
    });
  }

  const visitOrder = (e: Omit<HistoryEvent, 'ref'>) => (e.visitId ? sequenceOf.get(e.visitId) ?? 0 : 0);
  events.sort((a, b) =>
    a.at.localeCompare(b.at) || (a.workOrderId ?? '').localeCompare(b.workOrderId ?? '')
    || visitOrder(a) - visitOrder(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  return events.map((e, i) => ({ ref: `#${i + 1}`, ...e }));
}

/** JSON Schema of the model answer; `refs` can only name events that were sent. */
export function summarySchema(events: readonly HistoryEvent[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      lines: {
        type: 'array', minItems: 1, maxItems: 6,
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', maxLength: 240 },
            refs: { type: 'array', minItems: 1, items: { enum: events.map((e) => e.ref) } },
          },
          required: ['text', 'refs'],
        },
      },
    },
    required: ['lines'],
  };
}

export function summaryPrompt(events: readonly HistoryEvent[]): string {
  return [
    'Summarize the service history of one device for a field technician in at most 6 short lines.',
    'Use only the events below. Do not add facts, dates, causes or advice that are not in them.',
    'Every line lists in "refs" the event ids it is based on. Mention every visit.',
    'Events, oldest first (id | date | kind | text):',
    ...events.map((e) => `${e.ref} | ${e.at.slice(0, 10)} | ${e.kind} | ${e.text}`),
  ].join('\n');
}

// `refs` already links a line to its events; Gemini Nano also echoes them into the text,
// as "#2:", "(#3)" or "(refs: #1, #2)".
function withoutRefs(text: string): string {
  let out = text.replace(/\brefs?\s*:/gi, '').replace(/"?#\d+"?/g, '');
  for (let i = 0; i < 2; i++) out = out.replace(/[(\[][\s,]*[)\]]/g, '');
  return out.replace(/\(\s*$/, '').replace(/^[\s:,-]+/, '').replace(/\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Checks the model answer against the events and attaches dates and links from them.
 * Lines are ordered by their earliest event, so the order never depends on the model.
 * @throws InvalidModelOutputError on unknown refs, empty lines or a visit left out.
 */
export function parseSummary(raw: string, events: readonly HistoryEvent[]): DeviceHistorySummary {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new InvalidModelOutputError('summary is not JSON', raw);
  }
  const lines = (value as { lines?: unknown })?.lines;
  if (!Array.isArray(lines) || lines.length === 0) throw new InvalidModelOutputError('summary has no lines', raw);
  const index = new Map(events.map((e, i) => [e.ref, i]));
  const out = lines.map((line: unknown) => {
    const { text, refs } = (line ?? {}) as { text?: unknown; refs?: unknown };
    if (typeof text !== 'string' || text.trim() === '') throw new InvalidModelOutputError('summary line has no text', raw);
    if (!Array.isArray(refs) || refs.length === 0) throw new InvalidModelOutputError('summary line has no refs', raw);
    const at = [...new Set(refs)].map((r) => {
      const i = typeof r === 'string' ? index.get(r) : undefined;
      if (i === undefined) throw new InvalidModelOutputError(`unknown event ref ${String(r)}`, raw);
      return i;
    }).sort((a, b) => a - b);
    const clean = withoutRefs(text);
    if (clean === '') throw new InvalidModelOutputError('summary line has no text', raw);
    return { text: clean, at };
  });
  const cited = new Set(out.flatMap((l) => l.at));
  const missed = events.filter((e, i) => e.kind === 'visit' && !cited.has(i));
  if (missed.length > 0) throw new InvalidModelOutputError(`summary leaves out ${missed.map((e) => e.ref).join(', ')}`, raw);
  return {
    lines: out.sort((a, b) => a.at[0] - b.at[0]).map((l) => ({ text: l.text, events: l.at.map((i) => events[i]) })),
  };
}

/** PREFER_ON_DEVICE: Gemini Nano when Chrome has it, the cloud model otherwise. The input is approved shared data only. */
export async function createHistoryModel(events: readonly HistoryEvent[], modelName = DEFAULT_HISTORY_CLOUD_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, startAppCheck } = await import('../../lib/firebase/app');
  startAppCheck();
  const schema = summarySchema(events);
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.PREFER_ON_DEVICE,
    onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint: schema } },
    inCloudParams: {
      model: modelName,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0 },
    },
  });
}

// Gemini Nano tends to drop a later visit on the first answer; one more try usually covers it.
export const SUMMARY_ATTEMPTS = 2;

/**
 * Summary of `events` (from {@link deviceChronology}); null when there is nothing to summarize,
 * without calling any model. `origin` is the SDK `inferenceSource` of the accepted answer;
 * `ms` and `bytesSent` cover every attempt.
 * @throws InvalidModelOutputError when no attempt passes {@link parseSummary}.
 */
export async function summarizeDeviceHistory(
  events: readonly HistoryEvent[],
  model?: Pick<GenerativeModel, 'generateContent'>,
): Promise<AiRun<DeviceHistorySummary> | null> {
  if (events.length === 0) return null;
  const request = { contents: [{ role: 'user' as const, parts: [{ type: 'text' as const, text: summaryPrompt(events) }] }] };
  // Same measure as cloud/review.ts: UTF-8 size of the serialized request body.
  const requestBytes = new TextEncoder().encode(JSON.stringify(request)).length;
  const generator = model ?? (await createHistoryModel(events));
  const start = performance.now();
  let bytesSent = 0;
  for (let attempt = 1; ; attempt++) {
    const { response } = await generator.generateContent(request);
    const origin = response.inferenceSource;
    if (origin !== 'on_device' && origin !== 'in_cloud') {
      throw new InvalidModelOutputError(`unknown inference source ${String(origin)}`, origin);
    }
    if (origin === 'in_cloud') bytesSent += requestBytes;
    try {
      const data = parseSummary(response.text(), events);
      const ms = Math.round(performance.now() - start);
      return bytesSent > 0 ? { data, origin, ms, bytesSent } : { data, origin, ms };
    } catch (e) {
      if (!(e instanceof InvalidModelOutputError) || attempt >= SUMMARY_ATTEMPTS) throw e;
    }
  }
}
