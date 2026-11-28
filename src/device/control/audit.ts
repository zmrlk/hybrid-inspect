/**
 * Supervised control with the shared audit trail: every device read and write of one control
 * step becomes a `device.read` or `device.write` event, rejected writes included. An event holds
 * the device id, the setting key, the value and the outcome; readings and refusal texts stay in the
 * device journal, because a log export may carry customer details.
 */
import type { AuditEvent } from '../../domain';
import { buildAuditEvent, withAudit, type AuditContext } from '../../data/audit/events';
import type { Repository } from '../../data/repository';
import type { JournalEntry } from '../simulator';
import { execute, type Confirmation, type ControlTarget, type ExecuteResult, type Proposal } from './index';

/** `before` is the entry position in the device journal, so two identical reads stay two events. */
function eventFor(ctx: AuditContext, deviceId: string, entry: JournalEntry, seq: number): Promise<AuditEvent> {
  const write = entry.op === 'write';
  const after = write ? `${entry.key}:${entry.value}${entry.ok ? '' : ':rejected'}` : 'read';
  return buildAuditEvent(
    { ...ctx, at: entry.at }, write ? 'device.write' : 'device.read', { kind: 'device', id: deviceId }, `seq:${seq}`, after,
  );
}

export interface AuditedResult {
  result: ExecuteResult;
  audit: AuditEvent[];
}

/**
 * Runs {@link execute} and stores one audit event per journal entry it added. The longest form of
 * the write event (rejected) is built before the device is touched, so a key or value that cannot
 * be logged stops the write; all events are built before the first one is stored.
 * Values come from the approved `STEP_COMMANDS`, never from free text.
 */
export async function executeAudited(
  repo: Repository, ctx: AuditContext, deviceId: string,
  target: ControlTarget, proposal: Proposal, confirmation: Confirmation,
): Promise<AuditedResult> {
  const from = target.journal.length;
  await eventFor(ctx, deviceId, { at: ctx.at, op: 'write', key: proposal.key, value: proposal.value, ok: false }, from);
  const result = execute(target, proposal, confirmation);
  const events = await Promise.all(
    result.events.map((entry, i) => (entry.op === 'identify' ? null : eventFor(ctx, deviceId, entry, from + i))),
  );
  const audit: AuditEvent[] = [];
  for (const event of events) if (event) audit.push(await withAudit(repo, event, async () => {}));
  return { result, audit };
}
