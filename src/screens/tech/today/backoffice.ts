import type { CustomerDirectory } from '../customers/directory';
import { dueFollowUps, jobsOf, localDate, money, openJobs, quoteTotal, unpaidJobs } from '../job/jobs';

/**
 * Lines of fact about the technician's day, computed by code. The on-device summary may only
 * rewrite these; device names and amounts go in, customer names and addresses never do.
 */
export function dayFacts(directory: CustomerDirectory, today: string, networkVisits: number): string[] {
  const open = openJobs(directory);
  const unpaid = unpaidJobs(directory);
  const due = dueFollowUps(directory, today);
  const paidToday = jobsOf(directory).filter((j) => j.payment.status === 'paid' && j.closedAt && localDate(new Date(j.closedAt)) === today);
  const received = paidToday.reduce((sum, j) => sum + (j.payment.status === 'paid' ? Math.round(j.payment.amountEur * 100) : 0), 0) / 100;
  const owed = unpaid.reduce((sum, j) => sum + Math.round(quoteTotal(j.quote) * 100), 0) / 100;
  return [
    `Network visits scheduled today: ${networkVisits}.`,
    `Own jobs open: ${open.length}${open.length ? ` (${open.map((j) => j.device).join('; ')})` : ''}.`,
    `Unpaid jobs: ${unpaid.length}${unpaid.length ? `, ${money(owed)} owed` : ''}.`,
    `Paid today: ${paidToday.length}${paidToday.length ? `, ${money(received)} received` : ''}.`,
    due.length ? `Follow-ups due: ${due.map((j) => `${j.device} on ${j.followUp!.date}: ${j.followUp!.reason}`).join('; ')}.` : 'Follow-ups due: 0.',
  ];
}
