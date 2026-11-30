import type { CustomerDirectory, Job } from '../customers/directory';
import { dueFollowUps, jobsOf, localDate, money, openJobs, quoteTotal, unpaidJobs, wallTime } from '../job/jobs';

export type PlanState = 'todo' | 'waiting' | 'replied' | 'unpaid' | 'paid';
export type Reminder =
  | { kind: 'network' }
  | { kind: 'unpaid'; amount: string }
  | { kind: 'next'; date: string; reason: string; tomorrow: boolean };

export interface PlanRow {
  job: Job;
  /** `HH:MM` for today, `YYYY-MM-DD` for another day; without an agreed time, when the job was created. */
  time: string;
  /** First line of the customer's address; shown on this device only. */
  place: string | null;
  address: string | null;
  state: PlanState;
  reminders: Reminder[];
}

/** Case ids sent to the network, and those of them the network has answered. */
export interface NetworkState { sent: ReadonlySet<string>; replied: ReadonlySet<string> }

/**
 * The technician's own jobs for `today` (YYYY-MM-DD) in time order: open jobs due today or
 * without a time, closed jobs still unpaid, jobs paid today and follow-ups due by tomorrow.
 */
export function dayPlan(directory: CustomerDirectory, today: string, network: NetworkState): PlanRow[] {
  const next = new Date(`${today}T12:00`);
  next.setDate(next.getDate() + 1);
  const tomorrow = localDate(next);
  const rows = jobsOf(directory).flatMap((job): PlanRow[] => {
    const paid = job.payment.status === 'paid';
    const follow = job.followUp && job.followUp.date <= tomorrow ? job.followUp : null;
    const include = (!job.closedAt && (!job.scheduledAt || job.scheduledAt.slice(0, 10) <= today))
      || (job.closedAt && !paid)
      || (paid && job.closedAt && localDate(new Date(job.closedAt)) === today)
      || follow;
    if (!include) return [];
    const sent = network.sent.has(job.caseId);
    const replied = network.replied.has(job.caseId);
    const state: PlanState = paid ? 'paid' : job.closedAt ? 'unpaid' : replied ? 'replied' : sent ? 'waiting' : 'todo';
    const total = quoteTotal(job.quote);
    const reminders: Reminder[] = [];
    if (state === 'waiting') reminders.push({ kind: 'network' });
    if (!paid && (job.closedAt || total > 0)) reminders.push({ kind: 'unpaid', amount: money(total) });
    if (follow) reminders.push({ kind: 'next', date: follow.date, reason: follow.reason, tomorrow: follow.date === tomorrow });
    const address = directory.customers.find((c) => c.id === job.customerId)?.address ?? null;
    const when = job.scheduledAt ?? wallTime(new Date(job.createdAt));
    const time = when.startsWith(today) ? when.slice(11, 16) : when.slice(0, 10);
    return [{ job, time, place: address?.split(',')[0] ?? null, address, state, reminders }];
  });
  const key = (row: PlanRow) => row.job.scheduledAt ?? wallTime(new Date(row.job.createdAt));
  return rows.sort((a, b) => key(a).localeCompare(key(b)) || a.job.id.localeCompare(b.job.id));
}

/**
 * Lines of fact about the technician's day, computed by code. The on-device summary may only
 * rewrite these; device names and amounts go in, customer names and addresses never do.
 */
export function dayFacts(directory: CustomerDirectory, today: string, networkVisits: number, waiting: readonly Job[] = []): string[] {
  const open = openJobs(directory);
  const unpaid = unpaidJobs(directory);
  const due = dueFollowUps(directory, today);
  const paidToday = jobsOf(directory).filter((j) => j.payment.status === 'paid' && j.closedAt && localDate(new Date(j.closedAt)) === today);
  const received = paidToday.reduce((sum, j) => sum + (j.payment.status === 'paid' ? Math.round(j.payment.amountEur * 100) : 0), 0) / 100;
  const owed = unpaid.reduce((sum, j) => sum + Math.round(quoteTotal(j.quote) * 100), 0) / 100;
  return [
    `Network visits scheduled today: ${networkVisits}.`,
    `Own jobs open: ${open.length}${open.length ? ` (${open.map((j) => j.device).join('; ')})` : ''}.`,
    `Own jobs waiting for a network reply: ${waiting.length}${waiting.length ? ` (${waiting.map((j) => j.device).join('; ')})` : ''}.`,
    `Unpaid jobs: ${unpaid.length}${unpaid.length ? `, ${money(owed)} owed` : ''}.`,
    `Paid today: ${paidToday.length}${paidToday.length ? `, ${money(received)} received` : ''}.`,
    due.length ? `Follow-ups due: ${due.map((j) => `${j.device} on ${j.followUp!.date}: ${j.followUp!.reason}`).join('; ')}.` : 'Follow-ups due: 0.',
  ];
}
