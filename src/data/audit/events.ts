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

async function sha256Hex(s: string, chars: number): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, chars);
}

/**
 * The event id depends on the action, its target, the resulting state and the actor, so a retried
 * action maps to the same event instead of adding a second one.
 */
export async function auditEventId(
  action: AuditAction, target: AuditTarget, after: string | null, actorUid: string,
): Promise<string> {
  const key = `${action}|${target.kind}|${target.id}|${after ?? ''}|${actorUid}`;
  return `${action.replace('.', '_')}-${await sha256Hex(key, 16)}`;
}

/**
 * `before` and `after` are read before the action runs. A retry of an action that already
 * applied therefore has `before === after`; a real transition has them differ.
 */
export async function buildAuditEvent(
  ctx: AuditContext, action: AuditAction, target: AuditTarget, before: string | null, after: string | null,
): Promise<AuditEvent> {
  if (!AUDIT_TARGETS.includes(target.kind)) throw new AuditContentError('unknown target kind');
  token(before, 'before');
  token(after, 'after');
  return {
    id: await auditEventId(action, target, after, ctx.actor.uid),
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
 * When the id is taken: a retry (`before === after`) returns the first event; a new transition
 * back to an earlier state (for example a claim reopened and accepted again) gets its own event.
 * ponytail: action and event are two writes, not one transaction; if the event write fails the
 * action stays without an entry. Move both into a Firestore batch when the adapter supports one.
 */
export async function withAudit(repo: Repository, event: AuditEvent, apply: () => Promise<void>): Promise<AuditEvent> {
  await apply();
  const existing = await repo.get('auditEvents', event.id);
  if (existing && event.before === event.after) return existing;
  const stored = existing ? { ...event, id: `${event.id}-${await sha256Hex(`${event.at}|${event.before}`, 8)}` } : event;
  await repo.put('auditEvents', stored);
  return stored;
}

/** Stores the approved export of a case together with its `payload.approved` event. */
export async function approveExport(repo: Repository, ctx: AuditContext, approved: SharedCase): Promise<AuditEvent> {
  const previous = await repo.get('cases', approved.id);
  const event = await buildAuditEvent(
    ctx, 'payload.approved', { kind: 'case', id: approved.id },
    previous ? `v:${previous.payload.version}` : null, `v:${approved.payload.version}`,
  );
  return withAudit(repo, event, () => repo.put('cases', approved));
}

/** Stores a warranty decision on a claim together with its `claim.decided` event. */
export async function decideClaim(repo: Repository, ctx: AuditContext, decided: WarrantyClaim): Promise<AuditEvent> {
  if (!decided.decision) throw new AuditContentError('claim has no decision');
  const previous = await repo.get('claims', decided.id);
  const event = await buildAuditEvent(ctx, 'claim.decided', { kind: 'claim', id: decided.id }, previous?.status ?? null, decided.status);
  return withAudit(repo, event, () => repo.put('claims', decided));
}
