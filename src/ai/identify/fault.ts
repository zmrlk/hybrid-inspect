import type { DevicePack, FieldAction } from '../../domain';
import { latestPacks, type PackMatch } from '../../domain/packs/match';
import type { AiRun } from '../../lib/contracts';
import { InvalidModelOutputError } from '../../lib/contracts.validate';
import { blobToPart, generateOnDevice, onDeviceModel } from '../../lib/ai/onDevice';
import { downscale } from '../../lib/ai/local';

export const FAULT_CONFIDENCES = ['LIKELY', 'POSSIBLE'] as const;
export type FaultConfidence = (typeof FAULT_CONFIDENCES)[number];

/** How the fault was chosen: printed code, on-device model or the technician. */
export type FaultSource = 'fault_code' | 'on_device' | 'manual';

/**
 * The pack the card points to: a full match, or the single pack the model alone fits while the serial
 * is still missing or wrong. The serial is then checked again in Decision against the warranty card.
 */
export function packForCard(match: PackMatch): DevicePack | null {
  if (match.status === 'matched') return match.pack;
  if (match.reason === 'unknown_model' || match.candidates.length !== 1) return null;
  return match.candidates[0];
}

/** Approved actions of the pack; only these may be suggested, by the code or the model. */
export function packActions(actions: readonly FieldAction[], pack: DevicePack | null): FieldAction[] {
  return pack ? actions.filter(a => a.packId === pack.id && a.status === 'approved') : [];
}

/** Device models the technician can pick by hand, one entry per model of the newest packs. */
export function packModels(packs: readonly DevicePack[]): { model: string; pack: DevicePack }[] {
  return latestPacks(packs).flatMap(pack => pack.models.map(model => ({ model, pack })));
}

// ponytail: the code is the label that opens the manual quote ("E-HP: check …"); a pack field for fault
// codes would remove this convention, but it is a contract change.
const QUOTE_CODE = /^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)?):/;
const norm = (s: string) => s.toUpperCase().replace(/[\s\-_]/g, '');

/** Fault code an action's manual quote opens with, or null. */
export function actionCode(action: FieldAction): string | null {
  return QUOTE_CODE.exec(action.source.quote)?.[1] ?? null;
}

/**
 * The one approved action whose manual code is printed on the device or named in the note. No match or
 * more than one match returns null, and the model or the technician chooses instead.
 */
export function faultFromCode(actions: readonly FieldAction[], ...texts: (string | null | undefined)[]): FieldAction | null {
  const words = new Set(texts.flatMap(text => (text ?? '').split(/[^A-Za-z0-9-]+/)).filter(Boolean).map(norm));
  const hits = actions.filter(a => {
    const code = actionCode(a);
    return code !== null && words.has(norm(code));
  });
  return hits.length === 1 ? hits[0] : null;
}

export const NO_FAULT = 'NONE';

export function faultSchema(actions: readonly FieldAction[]) {
  return {
    type: 'object',
    properties: {
      actionId: { enum: [...actions.map(a => a.id), NO_FAULT] },
      confidence: { enum: [...FAULT_CONFIDENCES] },
    },
    required: ['actionId', 'confidence'],
  } as const;
}

export function faultPrompt(actions: readonly FieldAction[], symptom: string): string {
  const list = actions.map(a => `- ${a.id}: ${a.title}. Manual p. ${a.source.pdfPage}: "${a.source.quote}"`).join('\n');
  return `A field service technician photographed a device and wrote what is wrong.
Technician's note: ${JSON.stringify(symptom || 'none')}

Approved repair actions for this device, each with the manual text it comes from:
${list}

Pick the one action whose manual text fits the photo and the note. Return its id, or "${NO_FAULT}" when none fits or you cannot tell.
confidence: LIKELY when the note or the photo clearly shows what the manual text describes, otherwise POSSIBLE.
Return JSON only, matching the provided schema. Do not write repair steps.`;
}

export interface FaultPick { actionId: string | null; confidence: FaultConfidence }

/** Rejects any id outside the list, so the model can only point at an approved action. */
export function parseFault(raw: string, actions: readonly FieldAction[]): FaultPick {
  let v: { actionId?: unknown; confidence?: unknown };
  try {
    v = JSON.parse(raw) as typeof v;
  } catch {
    throw new InvalidModelOutputError('$: expected JSON', raw);
  }
  if (!FAULT_CONFIDENCES.includes(v.confidence as FaultConfidence)) throw new InvalidModelOutputError('$.confidence: expected LIKELY | POSSIBLE', raw);
  if (v.actionId === NO_FAULT) return { actionId: null, confidence: v.confidence as FaultConfidence };
  if (!actions.some(a => a.id === v.actionId)) throw new InvalidModelOutputError('$.actionId: not an approved action of this pack', raw);
  return { actionId: v.actionId as string, confidence: v.confidence as FaultConfidence };
}

/**
 * ONLY_ON_DEVICE choice of the likely fault among the pack's approved actions; the photo stays in the
 * browser. Throws `OnDeviceUnavailableError` without Gemini Nano, before any request is made.
 */
export async function pickFault(image: Blob, symptom: string, actions: readonly FieldAction[]): Promise<AiRun<FaultPick>> {
  const started = performance.now();
  if (actions.length === 0) return { data: { actionId: null, confidence: 'POSSIBLE' }, origin: 'on_device', ms: 0 };
  const model = onDeviceModel(faultSchema(actions));
  const part = await blobToPart(await downscale(image));
  const { text } = await generateOnDevice(model, [part, { type: 'text', text: faultPrompt(actions, symptom) }]);
  return { data: parseFault(text, actions), origin: 'on_device', ms: Math.round(performance.now() - started) };
}
