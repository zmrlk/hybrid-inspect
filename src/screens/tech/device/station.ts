/**
 * Pure view helpers of the device station (laptop, L1–L5). They only format what the device
 * profile, the import and the control results already hold; limits are enforced in
 * `src/device/control`, never here.
 */
import type { DeviceProfile } from '../../../domain/device-profile';
import type { Proposal } from '../../../device/control';

export type Tone = 'neutral' | 'success' | 'attention' | 'danger';

export const STEPS = [
  { path: '/tech/device', label: '1 · Read', icon: 'plug' },
  { path: '/tech/device/sanitize', label: '2 · Sanitize', icon: 'shield' },
  { path: '/tech/device/diagnose', label: '3 · Diagnosis', icon: 'doc' },
  { path: '/tech/device/write', label: '4 · Simulator', icon: 'chip' },
  { path: '/tech/device/verify', label: '5 · Before / After', icon: 'check' },
] as const;

export type StepPath = (typeof STEPS)[number]['path'];

const unitOf = (profile: DeviceProfile, key: string) => profile.readings.find((r) => r.key === key)?.unit ?? null;

export function withUnit(profile: DeviceProfile, key: string, value: string | undefined): string {
  if (value === undefined) return '—';
  const unit = unitOf(profile, key);
  const shown = unit === 'h' || /^counter\./.test(key) ? Number(value).toLocaleString('en-US') : value;
  return unit ? `${shown} ${unit}` : shown;
}

const OPS = { eq: '==', lt: '<', gt: '>' } as const;
const short = (key: string) => key.split('.').at(-1)!;

export interface Interlock { label: string; status: string; met: boolean }

/** The conditions of a proposed write as the technician confirms them, with the current reading. */
export function interlocks(proposal: Proposal, profile: DeviceProfile, current: Record<string, string>): Interlock[] {
  return proposal.setting.conditions.map((c) => {
    const value = current[c.reading];
    const unit = unitOf(profile, c.reading);
    const met = value !== undefined &&
      (c.op === 'eq' ? value === c.value : c.op === 'lt' ? Number(value) < Number(c.value) : Number(value) > Number(c.value));
    const reading = c.op === 'eq' ? (met ? 'Safe' : 'Blocked') : `${withUnit(profile, c.reading, value)}${met ? '' : ' · Blocked'}`;
    return { label: `${short(c.reading)} ${OPS[c.op]} ${c.value}${unit ? ` ${unit}` : ''}`, status: reading, met };
  });
}

/** Readings compared before and after the supervised write. */
export const COMPARED = ['fault.active', 'state.mode', 'sensor.evaporator_delta_k', 'sensor.hp_bar', 'sensor.fan_rpm'] as const;

export interface ComparisonRow extends Record<string, unknown> {
  key: string; before: string; after: string; status: string; tone: Tone;
}

const decimals = (v: string) => v.split('.')[1]?.length ?? 0;

function status(key: string, before: string | undefined, after: string | undefined, unit: string | null): [string, Tone] {
  if (key === 'fault.active') return after === 'none' ? ['Cleared', 'success'] : ['Active', 'danger'];
  if (key === 'state.mode') return after === 'heating' ? ['Running', 'success'] : [after ?? '—', 'neutral'];
  const delta = Number(after) - Number(before);
  if (before === undefined || after === undefined || !Number.isFinite(delta)) return ['—', 'neutral'];
  if (delta === 0) return ['Unchanged', 'attention'];
  const shown = Math.abs(delta).toFixed(Math.max(decimals(before), decimals(after)));
  return [`${delta > 0 ? '+' : '−'}${shown}${unit ? ` ${unit}` : ''}`, 'success'];
}

export function comparison(profile: DeviceProfile, before: Record<string, string>, after: Record<string, string>): ComparisonRow[] {
  return COMPARED.map((key) => {
    const [label, tone] = status(key, before[key], after[key], unitOf(profile, key));
    return {
      key: key.replace(/^sensor\./, ''), before: withUnit(profile, key, before[key]), after: withUnit(profile, key, after[key]),
      status: label, tone,
    };
  });
}

/** Headline of L5: whether the active fault cleared and how the exchanger ΔT moved. */
export function verdict(profile: DeviceProfile, before: Record<string, string>, after: Record<string, string>) {
  const fault = before['fault.active'];
  const cleared = fault !== 'none' && after['fault.active'] === 'none';
  const dt = 'sensor.evaporator_delta_k';
  const title = `${fault} ${cleared ? 'cleared' : 'still active'} · ΔT ${withUnit(profile, dt, before[dt])} → ${withUnit(profile, dt, after[dt])}`;
  return { cleared, title };
}

export const KIND_LABELS = {
  fix_on_site: 'Fix on site', file_warranty_claim: 'File claim', escalate: 'Escalate',
  collect_evidence: 'Collect evidence', stop: 'Stop',
} as const;

/** `NOT_COVERED` → `Not covered`. */
export const warrantyLabel = (status: string) => status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');

/** What happened to one site-data line of the export on the laptop. */
export function removalLabel(reasons: readonly string[]): [string, Tone] {
  if (reasons.includes('note_withheld')) return ['Withheld', 'attention'];
  if (reasons.includes('note_fragment')) return ['Trimmed', 'attention'];
  return reasons.length ? ['Stripped', 'success'] : ['Kept', 'danger'];
}
