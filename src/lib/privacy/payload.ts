import { SEVERITIES, type ApprovedPayload, type MaskBox, type PrivacyCheck, type ServiceCard } from '../contracts';
import demoCustomerNames from '../../data/demo-session/customerNames.json';
import { normalizeText } from '../../domain/text';
import { privacyStrings } from './strings';
import { applyMasks } from '../redaction/mask';

/** The only card fields that may leave the device; anything else blocks approval. */
export const PAYLOAD_CARD_FIELDS = ['equipment', 'serialNumber', 'symptom', 'workDone', 'nextStep', 'severity'] as const;

export type ContactKind = 'name' | 'phone' | 'email' | 'address';
export interface ContactFinding { field: keyof ServiceCard; kind: ContactKind }

export type RejectionReason = 'unmasked_image' | 'unknown_field' | 'invalid_card' | 'contact_data' | 'changed_after_approval';

/** Approval refused; `findings` lists the card fields that hold contact data. */
export class PayloadRejectedError extends Error {
  constructor(readonly reason: RejectionReason, message: string, readonly findings: ContactFinding[] = []) {
    super(message);
    this.name = 'PayloadRejectedError';
  }
}

// Holds only blobs produced by maskForCloud, with their mask count, so a raw photo cannot be approved by mistake.
const masked = new WeakMap<Blob, number>();
const sources = new WeakMap<Blob, Blob>();

/** Masks the photo for the cloud. Only the returned blob is accepted by {@link buildApprovedPayload}. */
export async function maskForCloud(image: Blob, boxes: MaskBox[]): Promise<Blob> {
  const jpeg = await applyMasks(image, boxes);
  masked.set(jpeg, boxes.filter((b) => b.width !== 0 && b.height !== 0).length);
  sources.set(jpeg, image);
  return jpeg;
}

/** Re-encodes a smaller copy of a masked export; the copy keeps the export's mask count and source photo. */
export async function resizedExport(exported: Blob, smaller: Blob): Promise<Blob> {
  const jpeg = await maskForCloud(smaller, []);
  masked.set(jpeg, maskCount(exported));
  const source = sources.get(exported);
  if (source) sources.set(jpeg, source);
  return jpeg;
}

/** The photo a {@link maskForCloud} export was made from, so consent given for it covers the export. */
export function maskSource(image: Blob): Blob | undefined {
  return sources.get(image);
}

/** True only for blobs returned by {@link maskForCloud}. */
export function isMaskedExport(image: Blob): boolean {
  return masked.has(image);
}

/** Number of non-empty masks painted into an export from {@link maskForCloud}; 0 for any other blob. */
export function maskCount(image: Blob): number {
  return masked.get(image) ?? 0;
}

// These patterns also apply when no local model is available.
const CONTACT_PATTERNS: [ContactKind, RegExp][] = [
  ['email', /[^\s@]+@[^\s@]+\.[a-z]{2,}/i],
  ['phone', /(?<![\p{L}\d-])\+?\d(?:[\s().-]?\d){8,14}(?![\p{L}\d])/u],
  ['phone', /(?<![\p{L}\d.-])\d{3}[-.]\d{4}(?![\p{L}\d.-])/u],
  ['address', /\b\d{1,5}\s+(?:\p{Lu}\p{Ll}+\s+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Boulevard|Blvd|Drive|Dr|Way|Court|Ct|Place|Pl)\b/u],
  ['address', /\b(?:ul|al|os|pl)\.\s*\p{Lu}/u],
  ['address', /\b\d{2}-\d{3}\s+\p{Lu}\p{Ll}+/u],
];

const words = (value: string) => normalizeText(value).match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? '';
const bundledNames = Object.values(demoCustomerNames);

/** Local contact-data check shared by card approval and questions that may reach the cloud. */
export function contactKinds(text: string, customerNames: readonly string[] = []): ContactKind[] {
  const kinds = new Set(CONTACT_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind));
  const content = ' ' + words(text) + ' ';
  for (const name of [...bundledNames, ...customerNames]) {
    // Directory labels may include a separate contact in parentheses.
    const aliases = name.split(/[()]/);
    if (aliases.some(alias => {
      const key = words(alias);
      return key && content.includes(' ' + key + ' ');
    })) {
      kinds.add('name');
      break;
    }
  }
  return [...kinds];
}

/** Deterministic contact-data check over the card's text fields, run next to the model's own review. */
export function findContactData(card: ServiceCard, customerNames?: readonly string[]): ContactFinding[] {
  const findings: ContactFinding[] = [];
  for (const field of PAYLOAD_CARD_FIELDS) {
    const value = card[field];
    if (field === 'severity' || typeof value !== 'string') continue;
    for (const kind of contactKinds(value, customerNames)) findings.push({ field, kind });
  }
  return findings;
}

/** Throws with field names and finding kinds only; the matched customer data stays on the device. */
export function assertCardPrivacy(card: ServiceCard, customerNames?: readonly string[]): void {
  const findings = findContactData(card, customerNames);
  if (findings.length) throw new PayloadRejectedError('contact_data', privacyStrings.privateCard, findings);
}

function toCard(input: unknown): ServiceCard {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new PayloadRejectedError('invalid_card', 'The service card is missing.');
  }
  const extra = Object.keys(input).filter((k) => !(PAYLOAD_CARD_FIELDS as readonly string[]).includes(k));
  if (extra.length > 0) throw new PayloadRejectedError('unknown_field', `Fields not allowed in the cloud payload: ${extra.join(', ')}.`);
  const o = input as Record<string, unknown>;
  const card = {} as Record<string, unknown>;
  for (const field of PAYLOAD_CARD_FIELDS) {
    const v = o[field] ?? null;
    const valid = field === 'severity' ? v === null || (SEVERITIES as readonly unknown[]).includes(v) : v === null || typeof v === 'string';
    if (!valid) throw new PayloadRejectedError('invalid_card', `Card field ${field} has an invalid value.`);
    card[field] = v;
  }
  return card as unknown as ServiceCard;
}

async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** First 16 hex chars of SHA-256 over the image hash and the card, in field order. */
async function versionOf(imageSha256: string, card: ServiceCard): Promise<string> {
  const canonical = JSON.stringify([imageSha256, ...PAYLOAD_CARD_FIELDS.map((f) => card[f])]);
  return (await sha256Hex(new TextEncoder().encode(canonical))).slice(0, 16);
}

/**
 * Builds the only payload the cloud may receive: the allowed card fields and the masked JPEG.
 * The result is frozen; any later edit of the photo, masks or card needs a new approval
 * (see {@link assertStillApproved}).
 * @throws PayloadRejectedError
 */
export async function buildApprovedPayload(
  card: unknown,
  maskedImage: Blob,
  now: Date = new Date(),
  privacyCheck: PrivacyCheck = 'model_clean',
  customerNames?: readonly string[],
): Promise<ApprovedPayload> {
  if (!isMaskedExport(maskedImage)) {
    throw new PayloadRejectedError('unmasked_image', 'Only the masked export can be sent to the cloud.');
  }
  const clean = toCard(card);
  assertCardPrivacy(clean, customerNames);
  const imageSha256 = await sha256Hex(await maskedImage.arrayBuffer());
  return Object.freeze({
    version: await versionOf(imageSha256, clean),
    card: Object.freeze(clean),
    image: maskedImage,
    imageSha256,
    approvedAt: now.toISOString(),
    privacyCheck,
  });
}

/**
 * Call right before sending: rejects when the card or masked image shown to the user no
 * longer matches what was approved, which voids the consent.
 * @throws PayloadRejectedError with reason `changed_after_approval`
 */
export async function assertStillApproved(payload: ApprovedPayload, currentCard: ServiceCard, currentImage: Blob): Promise<void> {
  const imageSha256 = currentImage === payload.image ? payload.imageSha256 : await sha256Hex(await currentImage.arrayBuffer());
  if (imageSha256 !== payload.imageSha256 || (await versionOf(imageSha256, toCard(currentCard))) !== payload.version) {
    throw new PayloadRejectedError('changed_after_approval', 'Changed after approval. Approve again before sending.');
  }
}
