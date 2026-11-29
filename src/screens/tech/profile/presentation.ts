import type { Authorization, Certification } from '../../../domain';
import type { LocalModelStatus } from '../../../lib/contracts';

export type Tone = 'success' | 'attention' | 'danger' | 'neutral';

/** Permits close to expiry get the attention tone this many days ahead. */
export const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 86_400_000;

const kinds: Record<Certification['kind'], string> = {
  f_gas: 'F-gas', electrical: 'SEP', gas: 'Gas', energy: 'Energy', manufacturer_training: 'Training',
};
const families: Record<Authorization['family'], string> = {
  heat_pump: 'heat pump', espresso_machine: 'espresso', industrial_pump: 'pump', washing_machine: 'washer',
};
const levels: Record<Authorization['level'], string> = {
  installer: 'Installer', installer_commissioning: 'Commissioning', installer_service: 'Service', service: 'Service',
};

export function certificateLabel(c: Pick<Certification, 'kind' | 'grade'>): string {
  return c.grade ? `${kinds[c.kind]} ${c.grade}` : kinds[c.kind];
}

export function authorizationLabel(a: Pick<Authorization, 'manufacturer' | 'family' | 'level'>): string {
  return `${a.manufacturer} ${families[a.family]} · ${levels[a.level]}`;
}

/** `validUntil` is an inclusive ISO day; `today` is the local ISO day. */
export function validity(validUntil: string | null, today: string): { tone: Tone; text: string; expired: boolean } {
  if (validUntil === null) return { tone: 'success', text: 'No expiry', expired: false };
  const days = Math.round((Date.parse(validUntil) - Date.parse(today)) / DAY_MS);
  if (days < 0) return { tone: 'danger', text: 'Expired', expired: true };
  if (days <= EXPIRY_WARNING_DAYS) return { tone: 'attention', text: `${days} d left`, expired: false };
  return { tone: 'success', text: validUntil.slice(0, 4), expired: false };
}

export function modelState(status: LocalModelStatus | null): { tone: Tone; text: string } {
  switch (status) {
    case 'available': return { tone: 'success', text: 'Available' };
    case 'downloading': return { tone: 'attention', text: 'Downloading' };
    case 'downloadable': return { tone: 'neutral', text: 'Not downloaded' };
    case 'unavailable': return { tone: 'attention', text: 'Unavailable' };
    default: return { tone: 'neutral', text: 'Checking' };
  }
}

export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

/** Local calendar day as ISO `YYYY-MM-DD`, so expiry follows the technician's own date. */
export function localDay(now: Date): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
}
