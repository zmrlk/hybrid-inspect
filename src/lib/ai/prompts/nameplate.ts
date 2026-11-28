import { GRID_CELLS, type AiRun, type GridCell, type PhotoCheck } from '../../contracts';
import { InvalidModelOutputError } from '../../contracts.validate';
import type { DevicePack } from '../../../domain/records';
import { matchPack, type PackMatch, type PackQuery } from '../../../domain/packs/match';
import { blobToPart, generateOnDevice, onDeviceModel } from '../onDevice';
import { downscale } from '../local';
import { measurePhoto, measuredPhotoCheck } from '../photoQuality';

export const NAMEPLATE_STATES = ['READABLE', 'UNREADABLE', 'NOT_VISIBLE'] as const;
export type NameplateState = (typeof NAMEPLATE_STATES)[number];

/** What the on-device model read from a nameplate or a display; stays on the device. */
export interface NameplateRead {
  nameplate: NameplateState;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  /** Fault code shown on the device display or written on a service sticker, e.g. "E07". */
  errorCode: string | null;
  /** A phone, its screen or another personal item covers part of the frame. */
  phoneInFrame: boolean;
  /** Cell of the 3x3 grid that holds the nameplate; suggested masks stop at it. Absent or null when unknown. */
  cell?: GridCell | null;
}

export type RetakeReason = 'no_nameplate' | 'unreadable' | 'blurry' | 'no_model' | 'no_serial' | 'phone_in_frame';

const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const field = nullable({ type: 'string', maxLength: 60 });

export const NAMEPLATE_SCHEMA = {
  type: 'object',
  properties: {
    nameplate: { enum: [...NAMEPLATE_STATES] },
    manufacturer: field,
    model: field,
    serialNumber: field,
    errorCode: nullable({ type: 'string', maxLength: 12 }),
    phoneInFrame: { type: 'boolean' },
    cell: nullable({ enum: [...GRID_CELLS] }),
  },
  required: ['nameplate', 'manufacturer', 'model', 'serialNumber', 'errorCode', 'phoneInFrame'],
} as const;

export const NAMEPLATE_PROMPT = `You read the equipment nameplate or display in one photo taken by a field service technician.
Return JSON only, matching the provided schema. Use JSON null, not the text "null", for anything you cannot read.

nameplate:
- READABLE: a nameplate is visible and its text is crisp.
- UNREADABLE: a nameplate is visible but blur, glare, dirt or the angle hides its text.
- NOT_VISIBLE: no nameplate or device label in the photo.

manufacturer, model, serialNumber: copy exactly as printed, character by character. Never guess or complete a partly hidden value; use null instead.
errorCode: a fault code shown on the device display or on a service sticker, e.g. "E07" or "F21"; null when none is shown.
phoneInFrame: true when a mobile phone, its screen, or a hand holding one covers any part of the photo.
cell: the cell of a 3x3 grid over the photo (top-left, top, top-right, left, center, right, bottom-left, bottom, bottom-right) that holds most of the nameplate; null when no nameplate is visible.
Never copy a person's name, phone number, email or address into any field.`;

const TEXT_FIELDS = ['manufacturer', 'model', 'serialNumber', 'errorCode'] as const;
const EMPTY = new Set(['', 'null', 'n/a', 'unknown', 'none']);

/** Validates the model output; placeholder strings become null. */
export function parseNameplate(raw: string): NameplateRead {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new InvalidModelOutputError('$: expected JSON', raw);
  }
  if (!NAMEPLATE_STATES.includes(v.nameplate as NameplateState)) throw new InvalidModelOutputError('$.nameplate: expected READABLE | UNREADABLE | NOT_VISIBLE', raw);
  if (typeof v.phoneInFrame !== 'boolean') throw new InvalidModelOutputError('$.phoneInFrame: expected boolean', raw);
  const read = { nameplate: v.nameplate as NameplateState, phoneInFrame: v.phoneInFrame } as NameplateRead;
  for (const key of TEXT_FIELDS) {
    const value = v[key];
    if (value !== null && typeof value !== 'string') throw new InvalidModelOutputError(`$.${key}: expected string or null`, raw);
    read[key] = value === null || EMPTY.has(value.trim().toLowerCase()) ? null : value.trim();
  }
  if (GRID_CELLS.includes(v.cell as GridCell)) read.cell = v.cell as GridCell;
  return read;
}

/**
 * ONLY_ON_DEVICE nameplate read through the `onDevice` guard; the photo never leaves the browser.
 * On a photo the pixel measures call blurred or glared, Gemini Nano invents plausible manufacturers
 * and models, so every text field is dropped and the photo must be retaken.
 * Throws `OnDeviceUnavailableError` without Gemini Nano, before any request is made.
 */
export async function readNameplate(image: Blob): Promise<AiRun<NameplateRead> & { measured: PhotoCheck }> {
  const started = performance.now();
  const model = onDeviceModel(NAMEPLATE_SCHEMA);
  const small = await downscale(image);
  const [measures, part] = await Promise.all([measurePhoto(small), blobToPart(small)]);
  const { text } = await generateOnDevice(model, [part, { type: 'text', text: NAMEPLATE_PROMPT }]);
  const data = parseNameplate(text);
  const measured = measuredPhotoCheck(measures);
  if (measured !== 'OK') for (const key of TEXT_FIELDS) data[key] = null;
  return { data, origin: 'on_device', ms: Math.round(performance.now() - started), measured };
}

/** Why the photo cannot be used as is; an empty list means the read can go to pack matching. */
export function retakeReasons(read: NameplateRead, measured: PhotoCheck = 'OK'): RetakeReason[] {
  const reasons: RetakeReason[] = [];
  if (read.phoneInFrame) reasons.push('phone_in_frame');
  if (read.nameplate === 'NOT_VISIBLE') return [...reasons, 'no_nameplate'];
  if (measured === 'BLURRY') reasons.push('blurry');
  else if (read.nameplate === 'UNREADABLE' || measured !== 'OK') reasons.push('unreadable');
  if (!read.model) reasons.push('no_model');
  if (!read.serialNumber) reasons.push('no_serial');
  return reasons;
}

/** The technician's corrections before approval; each one replaces the value read from the photo. */
export interface NameplateCorrection {
  model?: string | null;
  serialNumber?: string | null;
}

export function nameplateQuery(read: NameplateRead, correction: NameplateCorrection = {}): PackQuery {
  return {
    model: read.model,
    manualModel: correction.model?.trim() || null,
    serialNumber: correction.serialNumber?.trim() || read.serialNumber,
  };
}

/** Hands the local read (plus corrections) to the pack matcher. */
export function matchNameplate(packs: readonly DevicePack[], read: NameplateRead, correction: NameplateCorrection = {}): PackMatch {
  return matchPack(packs, nameplateQuery(read, correction));
}
