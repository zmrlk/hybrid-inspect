/**
 * Supervised control: an approved field action proposes a command from the device profile, a
 * person confirms it, and only then is it written, to the simulator and nowhere else. Conditions
 * are checked again at write time against a fresh read, and a second read measures the effect.
 */
import type { FieldAction } from '../../domain';
import type { DeviceProfile, DeviceSetting, WriteCheck } from '../../domain/device-profile';
import { checkWrite } from '../../domain/device-profile';
import { SIMULATED_SOURCE, type DeviceSimulator, type JournalEntry } from '../simulator';
import { STEP_COMMANDS } from './commands';

/** Anything the laptop is connected to; only a target with the simulated source accepts writes. */
export type ControlTarget = Pick<DeviceSimulator, 'read' | 'write' | 'journal'> & { readonly source: string };

export interface Proposal {
  actionId: string;
  step: number;
  stepText: string;
  key: string;
  value: string;
  setting: DeviceSetting;
  /** Human-readable limits from the profile, shown before the person confirms. */
  limits: string[];
  /** Result of the check against the readings at proposal time; re-run at execution. */
  check: WriteCheck;
}

export class ControlError extends Error {}

export function limitsOf(s: DeviceSetting): string[] {
  const unit = s.unit ? ` ${s.unit}` : '';
  return [
    ...(s.range ? [`${s.range.min} to ${s.range.max}${unit}, step ${s.range.step}`] : []),
    ...(s.allowed ? [`one of ${s.allowed.join(', ')}`] : []),
    ...s.conditions.map((c) => c.why),
  ];
}

/** Commands the approved action may propose on this device, each with its limits and a pre-check. */
export function proposeCommands(action: FieldAction, profile: DeviceProfile, current: Record<string, string>): Proposal[] {
  if (action.status !== 'approved' || !action.approvedBy) throw new ControlError('field action is not approved');
  if (action.packId !== profile.packId) throw new ControlError('field action belongs to another device pack');
  return STEP_COMMANDS.filter((c) => c.actionId === action.id).map((c) => {
    const setting = profile.settings.find((s) => s.key === c.key);
    const stepText = action.steps[c.step];
    if (!setting) throw new ControlError(`${c.key} is not a setting of profile ${profile.id}`);
    if (stepText === undefined) throw new ControlError(`${action.id} has no step ${c.step}`);
    return {
      actionId: action.id, step: c.step, stepText, key: c.key, value: c.value,
      setting, limits: limitsOf(setting), check: checkWrite(profile, current, c.key, c.value),
    };
  });
}

export type Confirmation = { confirmed: true; by: string } | { confirmed: false };

export interface Change {
  key: string;
  before: string | undefined;
  after: string | undefined;
}

export type ExecuteResult =
  | { status: 'cancelled' | 'refused'; reason: string; events: JournalEntry[] }
  | { status: 'written'; by: string; before: Record<string, string>; after: Record<string, string>; changes: Change[]; events: JournalEntry[] }
  | { status: 'rejected'; reason: string; by: string; before: Record<string, string>; events: JournalEntry[] };

/**
 * Writes one confirmed proposal. A cancel, a target that is not the simulator, or a breach found at
 * write time leaves the device state unchanged. `events` are the journal entries this call added.
 */
export function execute(target: ControlTarget, proposal: Proposal, confirmation: Confirmation): ExecuteResult {
  if (!confirmation.confirmed) return { status: 'cancelled', reason: 'cancelled by the technician', events: [] };
  if (target.source !== SIMULATED_SOURCE) {
    return { status: 'refused', reason: 'writes go only to the simulator', events: [] };
  }
  const from = target.journal.length;
  const before = target.read();
  const written = target.write(proposal.key, proposal.value);
  if (!written.ok) {
    return { status: 'rejected', reason: written.reason, by: confirmation.by, before, events: target.journal.slice(from) };
  }
  const after = target.read();
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const changes = keys.filter((k) => before[k] !== after[k]).map((k) => ({ key: k, before: before[k], after: after[k] }));
  return { status: 'written', by: confirmation.by, before, after, changes, events: target.journal.slice(from) };
}
