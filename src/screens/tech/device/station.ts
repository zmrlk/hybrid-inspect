/**
 * Pure view helpers of the device station (laptop, L1–L5). They only format what the device
 * profile, the import and the control results already hold; limits are enforced in
 * `src/device/control`, never here.
 */
import type { Certification, FieldAction, FieldActionThreshold } from '../../../domain';
import type { DeviceProfile } from '../../../domain/device-profile';
import type { QualificationKind } from '../../../domain/vocab';
import type { Proposal } from '../../../device/control';
import { certificateLabel } from '../profile/presentation';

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

const DT = 'sensor.evaporator_delta_k';
const SIGN = { lt: '<', gt: '>' } as const;

/** `< 8.0 K`: a catalogue threshold as the action states it. */
export const thresholdLabel = (t: Pick<FieldActionThreshold, 'op' | 'value' | 'unit'>, digits = 1) =>
  `${SIGN[t.op]} ${t.value.toFixed(digits)}${t.unit ? ` ${t.unit}` : ''}`;

/**
 * Why the readings support the catalogue action: the exchanger ΔT against the action's own
 * threshold from the manual, the active fault and the fan speed, and what the approved profile
 * says the excess points to, e.g.
 * `ΔT 11.2 K (> 8.0 K) with E-HP and 420 rpm points to a blocked exchanger.`
 * Null when the action has no ΔT threshold or the reading meets it: the screen then claims nothing.
 */
export function diagnosisReason(
  profile: DeviceProfile, read: Record<string, string>, thresholds: readonly FieldActionThreshold[] = [],
): string | null {
  const t = thresholds.find((x) => x.reading === DT);
  const dt = Number(read[DT]);
  if (!t || read[DT] === undefined || !(t.op === 'lt' ? dt > t.value : dt < t.value)) return null;
  const exceeded = thresholdLabel({ ...t, op: t.op === 'lt' ? 'gt' : 'lt' }, decimals(read[DT]));
  const also = [read['fault.active'], read['sensor.fan_rpm'] && withUnit(profile, 'sensor.fan_rpm', read['sensor.fan_rpm'])]
    .filter((x): x is string => !!x && x !== 'none');
  const meaning = /(points to [^.]+)/.exec(profile.readings.find((r) => r.key === DT)?.description ?? '')?.[1];
  return `ΔT ${withUnit(profile, DT, read[DT])} (${exceeded})${also.length ? ` with ${also.join(' and ')}` : ''}${meaning ? ` ${meaning}` : ''}.`;
}

export interface ActionStep { label: string; state: 'done' | 'current' | 'todo'; safety: boolean }

/**
 * Safety steps first, then the catalogue steps. Until the technician confirms the physical work
 * the first step is current; after it only the last (restore power, clear the fault) is left,
 * and the verified write completes it.
 */
export function actionSteps(action: Pick<FieldAction, 'safety' | 'steps'>, serviced: boolean, written: boolean): ActionStep[] {
  const all = [...action.safety.map((label) => ({ label, safety: true })), ...action.steps.map((label) => ({ label, safety: false }))];
  const current = written ? all.length : serviced ? all.length - 1 : 0;
  return all.map((s, i) => ({ ...s, state: i < current ? 'done' : i === current ? 'current' : 'todo' }));
}

/**
 * The technician's valid certificates for what the action requires, e.g. `SEP E · No F-gas`;
 * "No F-gas" says the action does not touch the refrigerant circuit. `met` is false when a
 * required certificate is missing or expired on `today` (ISO day).
 */
export function qualificationBadge(
  required: readonly QualificationKind[], certifications: readonly Certification[], today: string,
): { text: string; met: boolean } {
  const parts = required.map((kind) => {
    const valid = certifications.find((c) => c.kind === kind && (c.validUntil === null || c.validUntil >= today));
    return valid ? certificateLabel(valid) : `No valid ${certificateLabel({ kind, grade: null })}`;
  });
  const met = parts.every((p) => !p.startsWith('No valid'));
  return { text: [...parts, ...(required.includes('f_gas') ? [] : ['No F-gas'])].join(' · '), met };
}

/** Short screen labels of the read-only key prefixes; the reason stays in the profile data. */
const PREFIX_LABELS: Record<string, string> = {
  'identify.': 'Factory serial & model', 'counter.': 'Hours & dry-run evidence', 'safety.': 'Cut-out thresholds',
  'refrigerant.': 'F-gas loop', 'config.': 'Customer Wi-Fi & GPS',
};

export const prefixLabel = (f: { prefix: string; why: string }) => PREFIX_LABELS[f.prefix] ?? f.why;
