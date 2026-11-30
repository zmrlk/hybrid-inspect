import type { AiOrigin, ServiceCard } from '../../lib/contracts';
import { readNameplate, type NameplateRead } from '../../lib/ai/prompts/nameplate';

// Gemini Nano copies the printed label with the value ("S/N AW9-25-1182").
const SERIAL_LABEL = /^(?:S\/?N|SER(?:IAL)?(?:\s*(?:NO|NUMBER))?)[\s.:#]+/i;

/** The serial without a printed label in front of it; null stays null. */
export function cleanSerial(serial: string | null): string | null {
  return serial?.replace(SERIAL_LABEL, '').trim() || null;
}

/**
 * Applies a later nameplate read to the card: the serial always, the model only when the card has none,
 * so a corrected model is never overwritten. Null when the read gives no serial.
 */
export function applyNameplate(card: ServiceCard, read: Pick<NameplateRead, 'model' | 'serialNumber'>): ServiceCard | null {
  const serialNumber = cleanSerial(read.serialNumber);
  if (!serialNumber) return null;
  return { ...card, serialNumber, equipment: card.equipment ?? read.model };
}

/**
 * Reads a second photo of the nameplate on the device and returns the updated card, or null when the
 * serial cannot be read. The photo is only read, never stored or sent.
 */
export async function serialFromNameplate(card: ServiceCard, photo: Blob, onRead?: (origin: AiOrigin) => void): Promise<ServiceCard | null> {
  const run = await readNameplate(photo);
  onRead?.(run.origin);
  return applyNameplate(card, run.data);
}
