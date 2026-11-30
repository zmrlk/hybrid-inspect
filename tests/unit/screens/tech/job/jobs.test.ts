import { describe, expect, it } from 'vitest';
import { localSandbox } from '../../../../../src/app/context.svelte';
import { loadDirectory, updateDirectory, type CustomerDirectory } from '../../../../../src/screens/tech/customers/directory';
import {
  DEMO_CUSTOMER_ID, addCustomer, addressLine, closeUnpaid, createJob, currentJob, dueFollowUps, loadDemoVisit, markPaid,
  parseAmount, quoteTotal, unpaidJobs, updateJob,
} from '../../../../../src/screens/tech/job/jobs';
import { paymentText } from '../../../../../src/screens/tech/job/strings';
import { dayFacts } from '../../../../../src/screens/tech/today/backoffice';
import { fakeIndexedDb } from '../../../drafts/fakeIndexedDb';

const now = new Date(2026, 10, 29, 14, 30);
const empty: CustomerDirectory = { customers: [], devices: [] };
const customer = { name: '  Ana Sample  ', street: '14 Sample Street, Sampleton', flat: '3', phone: '', notes: '' };

function withJob() {
  const d = addCustomer(empty, customer, 'c1');
  return createJob(d, { customerId: 'c1', kind: 'offer', device: 'Washer WX-7', fault: 'Does not drain', scheduledAt: '2026-11-29T15:00' }, { job: 'j1', case: 'case1' }, now);
}

describe('technician jobs on this device', () => {
  it('adds a customer with the flat in the address line and refuses an empty name', () => {
    const d = addCustomer(empty, customer, 'c1');
    expect(d.customers[0]).toMatchObject({ id: 'c1', name: 'Ana Sample', address: '14 Sample Street, Sampleton, Flat 3', phone: null, history: [] });
    expect(addressLine('', '')).toBeNull();
    expect(addressLine('', '7')).toBe('Flat 7');
    expect(() => addCustomer(empty, { ...customer, name: ' ' }, 'c2')).toThrow('Enter the customer name.');
    expect(addCustomer(empty, { ...customer, name: 'x'.repeat(500) }, 'c3').customers[0].name).toHaveLength(160);
  });

  it('creates a job only for a known customer, with a device and a valid time', () => {
    expect(withJob().jobs).toHaveLength(1);
    const d = addCustomer(empty, customer, 'c1');
    const job = { customerId: 'c1', kind: 'work_order' as const, device: 'X', fault: '', scheduledAt: '' };
    expect(() => createJob(d, { ...job, customerId: 'nobody' }, { job: 'j', case: 'k' }, now)).toThrow('Choose or add');
    expect(() => createJob(d, { ...job, device: ' ' }, { job: 'j', case: 'k' }, now)).toThrow('Enter the device');
    expect(() => createJob(d, { ...job, scheduledAt: 'tomorrow' }, { job: 'j', case: 'k' }, now)).toThrow('YYYY-MM-DD');
  });

  it('marks paid, writes the visit to the customer history once and keeps totals in cents', () => {
    let d = updateJob(withJob(), 'j1', (j) => ({ ...j, note: 'Drain pump replaced', quote: [
      { itemId: 'a', label: 'A', qty: 3, unitEur: 0.1 }, { itemId: 'b', label: 'B', qty: 1, unitEur: 49 },
    ] }));
    expect(quoteTotal(d.jobs![0].quote)).toBe(49.3);
    d = closeUnpaid(d, 'j1', now);
    expect(unpaidJobs(d).map((j) => j.id)).toEqual(['j1']);
    d = markPaid(d, 'j1', 'card', 49.3, now);
    expect(unpaidJobs(d)).toEqual([]);
    expect(paymentText(d.jobs![0])).toBe('Paid · Card · €49.30');
    expect(d.customers[0].history).toEqual([{ visitId: 'j1', date: '2026-11-29', summary: 'Washer WX-7 · Drain pump replaced · Paid · Card · €49.30' }]);
    expect(() => markPaid(d, 'j1', 'cash', -1, now)).toThrow('Enter the amount');
    expect(() => markPaid(d, 'missing', 'cash', 1, now)).toThrow('no longer');
  });

  it('requires an explicit free visit to settle zero euros', () => {
    const directory = withJob();
    expect(() => markPaid(directory, 'j1', 'cash', 0, now)).toThrow();
    expect(() => markPaid(directory, 'j1', 'free', 1, now)).toThrow();
    expect(markPaid(directory, 'j1', 'free', 0, now).jobs![0].payment).toMatchObject({ method: 'free', status: 'paid', amountEur: 0 });
  });

  it('parses typed amounts strictly', () => {
    expect(['140', '140.50', '140,5', ' 0 '].map(parseAmount)).toEqual([140, 140.5, 140.5, 0]);
    expect(['', '-5', 'abc', '1.234', '100001', '1e3'].map(parseAmount)).toEqual([null, null, null, null, null, null]);
  });

  it('picks the job by selection, by open case, or none for the list', () => {
    const d = withJob();
    expect(currentJob(d, null, 'case1')?.id).toBe('j1');
    expect(currentJob(d, '', 'case1')).toBeUndefined();
    expect(currentJob(d, 'j1', 'other')?.id).toBe('j1');
  });

  it('lists follow-ups due and builds day facts without customer names or addresses', () => {
    let d = updateJob(withJob(), 'j1', (j) => ({ ...j, followUp: { date: '2026-11-29', reason: 'Bring door seal', origin: 'on_device' } }));
    expect(dueFollowUps(d, '2026-11-28')).toEqual([]);
    expect(dueFollowUps(d, '2026-11-29')).toHaveLength(1);
    d = markPaid(d, 'j1', 'cash', 140, now);
    const facts = dayFacts(d, '2026-11-29', 3).join('\n');
    expect(facts).toContain('Network visits scheduled today: 3.');
    expect(facts).toContain('Paid today: 1, €140.00 received.');
    expect(facts).not.toMatch(/Ana|Sample Street|Flat/);
  });

  it('loads one demo customer with a fictional address however often the juror clicks', () => {
    let d = loadDemoVisit(empty, { job: 'a', case: 'ca' }, now);
    d = loadDemoVisit(d, { job: 'b', case: 'cb' }, now);
    expect(d.customers.filter((c) => c.id === DEMO_CUSTOMER_ID)).toHaveLength(1);
    expect(d.customers[0].address).toBe('14 Sample Street, Sampleton, Flat 3');
    expect(d.jobs!.map((j) => j.id)).toEqual(['a', 'b']);
  });

  it('stores jobs in the existing local directory and reads older directories as having none', async () => {
    const db = fakeIndexedDb();
    const { repo, demoId, uid } = localSandbox();
    const app = { repo, technicianId: 'tech_01', session: { demoId, uid, can: () => true } };
    const before = await loadDirectory(app, db);
    expect(before.jobs).toBeUndefined();
    await updateDirectory(app, (d) => loadDemoVisit(d, { job: 'j', case: 'c' }, now), db);
    const after = await loadDirectory(app, db);
    expect(after.customers).toHaveLength(before.customers.length + 1);
    expect(after.jobs?.[0].id).toBe('j');
    await expect(updateDirectory(app, () => { throw new Error('refused'); }, db)).rejects.toThrow('refused');
    expect((await loadDirectory(app, db)).jobs).toHaveLength(1);
  });
});
