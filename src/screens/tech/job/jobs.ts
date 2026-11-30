import { formatDate } from '../../../lib/i18n/index.svelte';
import type { Customer } from '../../../domain';
import type { CustomerDirectory, Job, JobKind, PaymentMethod, QuoteLine } from '../customers/directory';

export const jobsOf = (directory: CustomerDirectory): Job[] => directory.jobs ?? [];

export interface NewCustomer { name: string; street: string; flat: string; phone: string; notes: string }

export const NAME_MAX = 160;
export const AMOUNT_MAX = 100_000;

/** Street and flat stay one address line, the shape `Customer.address` already has. */
export function addressLine(street: string, flat: string): string | null {
  const parts = [street.trim(), flat.trim() && `Flat ${flat.trim()}`].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export function addCustomer(directory: CustomerDirectory, input: NewCustomer, id: string): CustomerDirectory {
  const name = input.name.trim().slice(0, NAME_MAX);
  if (!name) throw new Error('Enter the customer name.');
  const customer: Customer = {
    id, name, phone: input.phone.trim() || null, email: null,
    address: addressLine(input.street, input.flat), notes: input.notes.trim() || null,
    deviceIds: [], history: [],
  };
  return { ...directory, customers: [...directory.customers, customer] };
}

export interface NewJob { customerId: string; kind: JobKind; deviceId?: string; device: string; fault: string; scheduledAt: string }

const WALL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function createJob(directory: CustomerDirectory, input: NewJob, ids: { job: string; case: string }, now: Date): CustomerDirectory {
  const customer = directory.customers.find(row => row.id === input.customerId);
  if (!customer) throw new Error('Choose or add the customer first.');
  const selected = directory.devices.find(row => row.id === input.deviceId);
  if (input.deviceId && (!selected || !customer.deviceIds.includes(input.deviceId))) {
    throw new Error('Choose a device belonging to this customer.');
  }
  const device = selected?.model ?? input.device.trim();
  if (!device) throw new Error('Enter the device.');
  const when = input.scheduledAt.trim();
  if (when && !WALL_TIME.test(when)) throw new Error('Use the time as YYYY-MM-DD HH:MM.');
  const job: Job = {
    id: ids.job, customerId: input.customerId, kind: input.kind, device, fault: input.fault.trim(),
    ...(selected && { deviceId: selected.id }),
    scheduledAt: when || null, caseId: ids.case, createdAt: now.toISOString(),
    note: '', noteOrigin: null, quote: [], quoteOrigin: null, followUp: null,
    payment: { status: 'unpaid' }, closedAt: null,
  };
  return { ...directory, jobs: [...jobsOf(directory), job] };
}

export function updateJob(directory: CustomerDirectory, id: string, change: (job: Job) => Job): CustomerDirectory {
  const jobs = jobsOf(directory);
  if (!jobs.some((j) => j.id === id)) throw new Error('This job is no longer on this device.');
  return { ...directory, jobs: jobs.map((j) => (j.id === id ? change(j) : j)) };
}

/** Totals in whole cents so a long quote never drifts by a rounding error. */
export function quoteTotal(lines: QuoteLine[]): number {
  return lines.reduce((sum, l) => sum + Math.round(l.unitEur * 100) * l.qty, 0) / 100;
}

const eur = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' });
export const money = (value: number) => eur.format(value);

/** Parses what the technician typed; `null` when it is not a usable amount. */
export function parseAmount(text: string): number | null {
  const normalized = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value <= AMOUNT_MAX ? value : null;
}

/** Records the payment and the visit in the customer's history in one change. */
export function markPaid(directory: CustomerDirectory, id: string, method: PaymentMethod, amountEur: number, now: Date): CustomerDirectory {
  if (!Number.isFinite(amountEur) || (method === 'free' ? amountEur !== 0 : amountEur <= 0) || amountEur > AMOUNT_MAX) throw new Error('Enter the amount received.');
  const paid = updateJob(directory, id, (job) => ({
    ...job, payment: { status: 'paid', method, amountEur, paidAt: now.toISOString() }, closedAt: job.closedAt ?? now.toISOString(),
  }));
  return recordVisit(paid, id, now);
}

/** Closes the job without payment; it stays on the unpaid list. */
export function closeUnpaid(directory: CustomerDirectory, id: string, now: Date): CustomerDirectory {
  return recordVisit(updateJob(directory, id, (job) => ({ ...job, closedAt: job.closedAt ?? now.toISOString() })), id, now);
}

export const methodLabels: Record<PaymentMethod, string> = { free: 'Free visit', cash: 'Cash', card: 'Card', transfer: 'Transfer' };

export function paymentLabel(job: Job): string {
  return job.payment.status === 'paid'
    ? `Paid · ${methodLabels[job.payment.method]} · ${money(job.payment.amountEur)}`
    : `Unpaid · ${money(quoteTotal(job.quote))}`;
}

function recordVisit(directory: CustomerDirectory, id: string, now: Date): CustomerDirectory {
  const job = jobsOf(directory).find((j) => j.id === id)!;
  const summary = [job.device, job.note.trim().split('\n')[0] || job.fault, paymentLabel(job)].filter(Boolean).join(' · ');
  const entry = { visitId: job.id, date: localDate(now), summary };
  return {
    ...directory,
    customers: directory.customers.map((c) => c.id !== job.customerId ? c
      : { ...c, history: [entry, ...c.history.filter((h) => h.visitId !== job.id)] }),
  };
}

/** A local wall time `YYYY-MM-DDTHH:mm` in the shared date format, e.g. "30 Nov 2026 18:02". */
export function scheduleText(wall: string | null): string | undefined {
  return wall ? formatDate(wall.slice(0, 10)) + ' ' + wall.slice(11, 16) : undefined;
}

export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function wallTime(d: Date): string {
  return `${localDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const unpaidJobs = (directory: CustomerDirectory) =>
  jobsOf(directory).filter((j) => j.closedAt && j.payment.status === 'unpaid');

export const openJobs = (directory: CustomerDirectory) => jobsOf(directory).filter((j) => !j.closedAt);

/** Follow-ups due on or before `day` (YYYY-MM-DD). */
export const dueFollowUps = (directory: CustomerDirectory, day: string) =>
  jobsOf(directory).filter((j) => j.followUp && j.followUp.date <= day);

/** The job to show: the one picked on this screen (`''` = none, the list), else the one whose case is open now. */
export function currentJob(directory: CustomerDirectory, picked: string | null, activeCaseId: string): Job | undefined {
  const jobs = jobsOf(directory);
  return picked !== null ? jobs.find((j) => j.id === picked) : jobs.find((j) => j.caseId === activeCaseId);
}

/** A fictional customer and work order for the juror; never a real address. */
export const DEMO_CUSTOMER: NewCustomer = {
  name: 'Ana Sample (demo customer)', street: '14 Sample Street, Sampleton', flat: '3', phone: '+00 555 0199', notes: 'Ring twice',
};
export const DEMO_CUSTOMER_ID = 'customer_demo_visit';

export function loadDemoVisit(directory: CustomerDirectory, ids: { job: string; case: string }, now: Date): CustomerDirectory {
  const withCustomer = directory.customers.some((c) => c.id === DEMO_CUSTOMER_ID)
    ? directory : addCustomer(directory, DEMO_CUSTOMER, DEMO_CUSTOMER_ID);
  return createJob(withCustomer, {
    customerId: DEMO_CUSTOMER_ID, kind: 'work_order', device: 'Tavmelby AW-9 heat pump',
    fault: 'No hot water since yesterday, error E2 on the display.', scheduledAt: wallTime(now),
  }, ids, now);
}
