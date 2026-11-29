import type { ServiceCard } from '../../lib/contracts';
import { readNameplate, type NameplateRead } from '../../lib/ai/prompts/nameplate';

/**
 * Applies a later nameplate read to the card: the serial always, the model only when the card has none,
 * so a corrected model is never overwritten. Null when the read gives no serial.
 */
export function applyNameplate(card: ServiceCard, read: Pick<NameplateRead, 'model' | 'serialNumber'>): ServiceCard | null {
  if (!read.serialNumber) return null;
  return { ...card, serialNumber: read.serialNumber, equipment: card.equipment ?? read.model };
}

/**
 * Reads a second photo of the nameplate on the device and returns the updated card, or null when the
 * serial cannot be read. The photo is only read, never stored or sent.
 */
export async function serialFromNameplate(card: ServiceCard, photo: Blob): Promise<ServiceCard | null> {
  return applyNameplate(card, (await readNameplate(photo)).data);
}
