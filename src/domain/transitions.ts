import type { ClaimStatus, FieldActionStatus, Permission, VisitStatus, WorkOrderStatus } from './vocab';

interface Transition<S extends string> { from: S; to: S; permission: Permission }

/** State machines as data; Firestore rules mirror the claim machine, the UI uses all of them. */
export const TRANSITIONS = {
  workOrder: [
    { from: 'open', to: 'scheduled', permission: 'workorder.assign' },
    { from: 'open', to: 'in_progress', permission: 'case.capture' },
    { from: 'scheduled', to: 'in_progress', permission: 'case.capture' },
    { from: 'in_progress', to: 'resolved', permission: 'case.capture' },
    { from: 'in_progress', to: 'second_visit_needed', permission: 'case.capture' },
    { from: 'second_visit_needed', to: 'scheduled', permission: 'workorder.assign' },
    { from: 'resolved', to: 'closed', permission: 'workorder.assign' },
    { from: 'open', to: 'cancelled', permission: 'workorder.assign' },
    { from: 'scheduled', to: 'cancelled', permission: 'workorder.assign' },
  ] as Transition<WorkOrderStatus>[],
  visit: [
    { from: 'planned', to: 'on_site', permission: 'case.capture' },
    { from: 'on_site', to: 'completed', permission: 'case.capture' },
    { from: 'planned', to: 'cancelled', permission: 'visit.plan' },
  ] as Transition<VisitStatus>[],
  claim: [
    { from: 'draft', to: 'submitted', permission: 'claim.submit' },
    { from: 'submitted', to: 'needs_info', permission: 'claim.request_info' },
    { from: 'needs_info', to: 'submitted', permission: 'claim.submit' },
    { from: 'submitted', to: 'accepted', permission: 'claim.decide' },
    { from: 'submitted', to: 'rejected', permission: 'claim.decide' },
    { from: 'submitted', to: 'unjustified', permission: 'claim.decide' },
  ] as Transition<ClaimStatus>[],
  fieldAction: [
    { from: 'ai_draft', to: 'approved', permission: 'fieldaction.approve' },
    { from: 'approved', to: 'withdrawn', permission: 'fieldaction.approve' },
    { from: 'ai_draft', to: 'withdrawn', permission: 'fieldaction.approve' },
  ] as Transition<FieldActionStatus>[],
} as const;

export type Machine = keyof typeof TRANSITIONS;

export class InvalidTransitionError extends Error {
  constructor(readonly machine: Machine, readonly from: string, readonly to: string, reason: string) {
    super(`${machine}: ${from} -> ${to} ${reason}`);
    this.name = 'InvalidTransitionError';
  }
}

/** Throws unless `from -> to` exists in `machine` and `permissions` holds its permission. */
export function assertTransition(machine: Machine, from: string, to: string, permissions: readonly Permission[]): void {
  const t = (TRANSITIONS[machine] as Transition<string>[]).find((x) => x.from === from && x.to === to);
  if (!t) throw new InvalidTransitionError(machine, from, to, 'is not a valid transition');
  if (!permissions.includes(t.permission)) throw new InvalidTransitionError(machine, from, to, `needs ${t.permission}`);
}

export function canTransition(machine: Machine, from: string, to: string, permissions: readonly Permission[]): boolean {
  try {
    assertTransition(machine, from, to, permissions);
    return true;
  } catch {
    return false;
  }
}
