/**
 * Audit trail for actions that change shared state. Each action writes exactly one AuditEvent,
 * built only from technical identifiers and state tokens, never from customer content.
 */
import type { AuditAction, AuditEvent, SharedCase, WarrantyClaim } from '../../domain';
import { AUDIT_TARGETS } from '../../domain';
import type { Repository } from '../repository';

export type AuditActor = AuditEvent['actor'];
export type AuditTarget = AuditEvent['target'];

/** Context every audited action needs: who acts, in which network, and when. */
export interface AuditContext {
  networkId: string;
  actor: AuditActor;
  at: string;
}

/**
 * State before and after the action as a short token (status, version, decision kind).
 * Spaces and free text are rejected, so a note with a phone number or address cannot reach the log.
 */
const STATE_TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;

export class AuditContentError extends Error {}

function token(value: string | null, field: string): string | null {
  if (value !== null && !STATE_TOKEN.test(value)) throw new AuditContentError(`${field} must be a state token`);
  return value;
}

/** FNV-1a 32-bit; only needs to be stable, not secret. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The event id depends only on the action, its target and the resulting state, so a retried
 * action maps to the same event instead of adding a second one.
 */
export function auditEventId(action: AuditAction, target: AuditTarget, after: string | null): string {
  return `${action.replace('.', '_')}-${fnv1a(`${action}|${target.kind}|${target.id}|${after ?? ''}`)}`;
}

export function buildAuditEvent(
  ctx: AuditContext, action: AuditAction, target: AuditTarget, before: string | null, after: string | null,
): AuditEvent {
  if (!AUDIT_TARGETS.includes(target.kind)) throw new AuditContentError('unknown target kind');
  token(before, 'before');
  token(after, 'after');
  return {
    id: auditEventId(action, target, after),
    networkId: ctx.networkId,
    action,
    actor: ctx.actor,
    target,
    at: ctx.at,
    summary: `${action} ${target.kind}/${target.id}: ${before ?? 'none'} -> ${after ?? 'none'}`,
    before,
    after,
  };
}

/**
 * Runs `apply`, then writes the matching event. A failing `apply` leaves no event.
 * If the event already exists (a retry of the same action), it is kept as first written.
 * ponytail: action and event are two writes, not one transaction; if the event write fails the
 * action stays without an entry. Move both into a Firestore batch when the adapter supports one.
 */
export async function withAudit(repo: Repository, event: AuditEvent, apply: () => Promise<void>): Promise<AuditEvent> {
  await apply();
  const existing = await repo.get('auditEvents', event.id);
  if (existing) return existing;
  await repo.put('auditEvents', event);
  return event;
}

/** Stores the approved export of a case together with its `payload.approved` event. */
export async function approveExport(repo: Repository, ctx: AuditContext, approved: SharedCase): Promise<AuditEvent> {
  const previous = await repo.get('cases', approved.id);
  const event = buildAuditEvent(
    ctx, 'payload.approved', { kind: 'case', id: approved.id },
    previous ? `v:${previous.payload.version}` : null, `v:${approved.payload.version}`,
  );
  return withAudit(repo, event, () => repo.put('cases', approved));
}

/** Stores a warranty decision on a claim together with its `claim.decided` event. */
export async function decideClaim(repo: Repository, ctx: AuditContext, decided: WarrantyClaim): Promise<AuditEvent> {
  if (!decided.decision) throw new AuditContentError('claim has no decision');
  const previous = await repo.get('claims', decided.id);
  const event = buildAuditEvent(ctx, 'claim.decided', { kind: 'claim', id: decided.id }, previous?.status ?? null, decided.status);
  return withAudit(repo, event, () => repo.put('claims', decided));
}
