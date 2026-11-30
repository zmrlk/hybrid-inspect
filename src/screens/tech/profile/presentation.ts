import type { Authorization, Certification } from '../../../domain';
import type { LocalModelStatus } from '../../../lib/contracts';
import { strings as s } from './strings';

export type Tone = 'success' | 'attention' | 'danger' | 'neutral';

/** Permits close to expiry get the attention tone this many days ahead. */
export const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 86_400_000;

const kinds = {
  f_gas: 'kindFGas', electrical: 'kindElectrical', gas: 'kindGas', energy: 'kindEnergy', manufacturer_training: 'kindTraining',
} as const satisfies Record<Certification['kind'], keyof typeof s>;
const families = {
  heat_pump: 'familyHeatPump', espresso_machine: 'familyEspresso', industrial_pump: 'familyPump', washing_machine: 'familyWasher',
} as const satisfies Record<Authorization['family'], keyof typeof s>;
const levels = {
  installer: 'levelInstaller', installer_commissioning: 'levelCommissioning', installer_service: 'levelService', service: 'levelService',
} as const satisfies Record<Authorization['level'], keyof typeof s>;

export function certificateLabel(c: Pick<Certification, 'kind' | 'grade'>): string {
  return c.grade ? `${s[kinds[c.kind]]} ${c.grade}` : s[kinds[c.kind]];
}

export function authorizationLabel(a: Pick<Authorization, 'manufacturer' | 'family' | 'level'>): string {
  return `${a.manufacturer} ${s[families[a.family]]} · ${s[levels[a.level]]}`;
}

/** `validUntil` is an inclusive ISO day; `today` is the local ISO day. */
export function validity(validUntil: string | null, today: string): { tone: Tone; text: string; expired: boolean } {
  if (validUntil === null) return { tone: 'success', text: s.noExpiry, expired: false };
  const days = Math.round((Date.parse(validUntil) - Date.parse(today)) / DAY_MS);
  if (days < 0) return { tone: 'danger', text: s.expired, expired: true };
  if (days <= EXPIRY_WARNING_DAYS) return { tone: 'attention', text: s.daysLeft(days), expired: false };
  return { tone: 'success', text: validUntil.slice(0, 4), expired: false };
}

export function modelState(status: LocalModelStatus | null): { tone: Tone; text: string } {
  switch (status) {
    case 'available': return { tone: 'success', text: s.modelAvailable };
    case 'downloading': return { tone: 'attention', text: s.modelDownloading };
    case 'downloadable': return { tone: 'neutral', text: s.modelNotDownloaded };
    case 'unavailable': return { tone: 'attention', text: s.modelUnavailable };
    default: return { tone: 'neutral', text: s.modelChecking };
  }
}

export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

/** Local calendar day as ISO `YYYY-MM-DD`, so expiry follows the technician's own date. */
export function localDay(now: Date): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
}
