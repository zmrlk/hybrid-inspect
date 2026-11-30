/**
 * Customer visit report. The customer's contact never reaches a model: a model only turns the
 * technical part (outcome, work, parts) into a plain-language summary, and the contact is joined
 * to it on the device. The summary runs on-device first; the cloud sees the technical part only
 * after the technician approved that exact object, and with neither the report uses a template.
 */
import { GoogleAIBackend, InferenceMode, getAI, getGenerativeModel, type GenerativeModel } from 'firebase/ai';
import type { AiOrigin, ServiceCard } from '../../lib/contracts';
import { InvalidModelOutputError } from '../../lib/contracts.validate';
import { generateOnDevice, onDeviceModel } from '../../lib/ai/onDevice';
import type { Customer } from '../../domain/local';
import type { Device, ServiceDecision, SiteContact, Visit } from '../../domain/records';
import type { VisitOutcome } from '../../domain/vocab';

export const DEFAULT_REPORT_CLOUD_MODEL = 'gemini-3.5-flash-lite';
export const SUMMARY_MAX_LENGTH = 600;

/** Everything a model may read. Built without any customer input; `assertNoCustomerData` checks free text. */
export interface TechnicalPart {
  deviceModel: string | null;
  serialNumber: string | null;
  outcome: VisitOutcome | null;
  symptom: string | null;
  workDone: string | null;
  nextStep: string | null;
  warrantyStatus: ServiceDecision['warranty']['status'] | null;
  parts: { partNumber: string; name: string; qty: number }[];
}

export interface ReportContact {
  name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

/** Device-only preview; never passed to a model, Firestore or the network side. */
export interface VisitReport {
  visitId: string;
  date: string | null;
  contact: ReportContact;
  technical: TechnicalPart;
  summary: string;
  origin: AiOrigin;
  ms: number;
  bytesSent: number;
  /** Why a model answer was not used, or null when the model answered. */
  fallbackReason: string | null;
}

export class CustomerDataInTechnicalPartError extends Error {
  constructor() {
    super('The technical part contains customer contact data; remove it before it can leave the device.');
    this.name = 'CustomerDataInTechnicalPartError';
  }
}

type ModelLike = Pick<GenerativeModel, 'generateContent'>;

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: { summary: { type: 'string', maxLength: SUMMARY_MAX_LENGTH } },
  required: ['summary'],
} as const;

const OUTCOME_TEXT: Record<VisitOutcome, string> = {
  fixed: 'The device was repaired during the visit.',
  parts_needed: 'Parts are needed; a follow-up visit will be arranged.',
  escalated: 'The case was passed to the manufacturer support team.',
  not_covered_quoted: 'The repair is not covered by the warranty; a quote was prepared.',
  customer_action: 'An action by the customer is needed before the repair can continue.',
  no_access: 'The device could not be accessed during the visit.',
};

export function technicalPart(input: {
  visit: Pick<Visit, 'outcome' | 'partsUsed'>;
  device: Pick<Device, 'model' | 'serialNumber'> | null;
  card: ServiceCard;
  decision: Pick<ServiceDecision, 'warranty'> | null;
  partNames: Record<string, string>;
}): TechnicalPart {
  const { visit, device, card, decision, partNames } = input;
  return {
    deviceModel: device?.model ?? card.equipment,
    serialNumber: device?.serialNumber ?? card.serialNumber,
    outcome: visit.outcome,
    symptom: card.symptom,
    workDone: card.workDone,
    nextStep: card.nextStep,
    warrantyStatus: decision?.warranty.status ?? null,
    parts: visit.partsUsed.map((p) => ({ partNumber: p.partNumber, name: partNames[p.partNumber] ?? p.partNumber, qty: p.qty })),
  };
}

export function reportContact(customer: Customer | null, site: SiteContact | null): ReportContact {
  const siteAddress = site ? `${site.addressLine}, ${site.postalCode} ${site.city}` : null;
  return {
    name: customer?.name ?? site?.contactName ?? null,
    phone: customer?.phone ?? site?.contactPhone ?? null,
    email: customer?.email ?? null,
    address: customer?.address ?? siteAddress,
  };
}

const digits = (s: string) => s.replace(/\D/g, '');

/**
 * Throws when a contact value appears in the technical part, e.g. a name typed into "work done".
 * Exact substring match only: a misspelt or partial name is not caught.
 */
export function assertNoCustomerData(technical: TechnicalPart, contact: ReportContact): void {
  const text = JSON.stringify(technical).toLowerCase();
  const textDigits = digits(text);
  for (const value of Object.values(contact)) {
    if (!value) continue;
    const v = value.trim().toLowerCase();
    if (v.length >= 3 && text.includes(v)) throw new CustomerDataInTechnicalPartError();
    // Last 9 digits, so a number written without its country code still matches.
    const d = digits(v).slice(-9);
    if (d.length >= 7 && textDigits.includes(d)) throw new CustomerDataInTechnicalPartError();
  }
}

// Approval is bound to the exact frozen object the technician saw; any edit builds a new, unapproved one.
const approvedForCloud = new WeakSet<TechnicalPart>();

/** Call only from the click handler of the button that shows the technical part being sent. */
export function approveTechnicalPartForCloud(technical: TechnicalPart, contact: ReportContact): Readonly<TechnicalPart> {
  assertNoCustomerData(technical, contact);
  const frozen = Object.freeze({ ...technical, parts: Object.freeze(technical.parts.map((p) => Object.freeze({ ...p }))) }) as TechnicalPart;
  approvedForCloud.add(frozen);
  return frozen;
}

export function summaryPrompt(technical: TechnicalPart): string {
  return [
    'Write a short visit summary for the device owner in plain English, at most 4 sentences.',
    'Use only the facts in the JSON below. Do not add repair instructions, prices or promises.',
    'Mention the parts used by name. Answer as JSON {"summary": "..."}.',
    JSON.stringify(technical),
  ].join('\n');
}

export function templateSummary(t: TechnicalPart): string {
  const lines = [
    t.deviceModel ? `Device: ${t.deviceModel}${t.serialNumber ? ` (serial ${t.serialNumber})` : ''}.` : null,
    t.outcome ? OUTCOME_TEXT[t.outcome] : null,
    t.workDone ? `Work done: ${t.workDone}` : null,
    t.parts.length ? `Parts used: ${t.parts.map((p) => `${p.qty} × ${p.name}`).join(', ')}.` : 'No parts were used.',
    t.nextStep ? `Next step: ${t.nextStep}` : null,
  ];
  return lines.filter(Boolean).join(' ');
}

function parseSummary(raw: string): string {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new InvalidModelOutputError('summary is not JSON', raw);
  }
  const summary = (value as { summary?: unknown })?.summary;
  if (typeof summary !== 'string' || !summary.trim() || summary.length > SUMMARY_MAX_LENGTH) {
    throw new InvalidModelOutputError('summary is missing, empty or too long', raw);
  }
  return summary.trim();
}

async function createCloudModel(): Promise<GenerativeModel> {
  const { firebaseApp, assertCloudConfigured } = await import('../../lib/firebase/app');
  assertCloudConfigured();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: DEFAULT_REPORT_CLOUD_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SUMMARY_SCHEMA, temperature: 0 },
    },
  });
}

export interface ReportModels {
  onDevice?: () => ModelLike;
  cloud?: () => Promise<ModelLike>;
}

interface SummaryRun { summary: string; origin: AiOrigin; ms: number; bytesSent: number; fallbackReason: string | null }

const reason = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

async function summarize(technical: TechnicalPart, contact: ReportContact, models: ReportModels): Promise<SummaryRun> {
  const parts = [{ type: 'text' as const, text: summaryPrompt(technical) }];
  let fallbackReason: string;
  try {
    const model = (models.onDevice ?? (() => onDeviceModel(SUMMARY_SCHEMA)))();
    const run = await generateOnDevice(model as GenerativeModel, parts);
    return { summary: parseSummary(run.text), origin: run.origin, ms: run.ms, bytesSent: 0, fallbackReason: null };
  } catch (e) {
    fallbackReason = reason(e);
  }
  if (approvedForCloud.has(technical)) {
    try {
      assertNoCustomerData(technical, contact);
      const model = await (models.cloud ?? createCloudModel)();
      const request = { contents: [{ role: 'user' as const, parts }] };
      const bytesSent = new TextEncoder().encode(JSON.stringify(request)).length;
      const start = performance.now();
      const { response } = await model.generateContent(request);
      const ms = Math.round(performance.now() - start);
      if (response.inferenceSource !== 'in_cloud') {
        throw new InvalidModelOutputError(`expected in_cloud inference, got ${String(response.inferenceSource)}`, response.inferenceSource);
      }
      return { summary: parseSummary(response.text()), origin: response.inferenceSource, ms, bytesSent, fallbackReason: null };
    } catch (e) {
      fallbackReason = `${fallbackReason}; ${reason(e)}`;
    }
  }
  return { summary: templateSummary(technical), origin: 'manual', ms: 0, bytesSent: 0, fallbackReason };
}

/**
 * Builds the report preview on the device. Never throws for a missing or failing model: the
 * summary then comes from a template and `origin` is `manual`.
 */
export async function buildVisitReport(
  input: { visitId: string; date: string | null; technical: TechnicalPart; contact: ReportContact },
  models: ReportModels = {},
): Promise<VisitReport> {
  const run = await summarize(input.technical, input.contact, models);
  return { visitId: input.visitId, date: input.date, contact: input.contact, technical: input.technical, ...run };
}
