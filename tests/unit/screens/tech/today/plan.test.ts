import { describe, expect, it } from 'vitest';
import type { CustomerDirectory } from '../../../../../src/screens/tech/customers/directory';
import { addCustomer, closeUnpaid, createJob, markPaid, updateJob } from '../../../../../src/screens/tech/job/jobs';
import { dayFacts, dayPlan } from '../../../../../src/screens/tech/today/backoffice';

const now = new Date(2026, 10, 30, 9, 0);
const today = '2026-11-30';
const none = { sent: new Set<string>(), replied: new Set<string>() };

function directory(): CustomerDirectory {
  let d: CustomerDirectory = addCustomer({ customers: [], devices: [] }, { name: 'Nora Sample', street: 'Sample Street 14, 00-001 Sampleton', flat: '12B', phone: '', notes: '' }, 'c1');
  const job = (id: string, device: string, scheduledAt: string) =>
    createJob(d, { customerId: 'c1', kind: 'work_order', device, fault: '', scheduledAt }, { job: id, case: 'case_' + id }, now);
  d = job('washer', 'Velqorvex WV-7', '');
  d = job('late', 'Halvorn HX-850', '2026-11-30T15:00');
  d = job('early', 'Tavmelby AW-9', '2026-11-30T08:30');
  d = job('future', 'Brevaro Duo 2', '2026-12-04T10:00');
  return d;
}

describe('day plan from local jobs', () => {
  it('orders today in time, skips future jobs and shortens the address', () => {
    const plan = dayPlan(directory(), today, none);
    expect(plan.map((r) => r.job.id)).toEqual(['early', 'washer', 'late']);
    expect(plan.map((r) => r.time)).toEqual(['08:30', '09:00', '15:00']);
    expect(plan[0]).toMatchObject({ state: 'todo', place: 'Sample Street 14', reminders: [] });
  });

  it('follows the washer from sent to replied to unpaid to paid', () => {
    let d = directory();
    const washer = () => dayPlan(d, today, net).find((r) => r.job.id === 'washer')!;
    let net = { sent: new Set(['case_washer']), replied: new Set<string>() };
    expect(washer()).toMatchObject({ state: 'waiting', reminders: [{ kind: 'network' }] });
    net = { sent: net.sent, replied: new Set(['case_washer']) };
    d = updateJob(d, 'washer', (j) => ({ ...j, quote: [{ itemId: 'q', label: 'Call-out fee', qty: 1, unitEur: 45 }] }));
    expect(washer()).toMatchObject({ state: 'replied', reminders: [{ kind: 'unpaid', amount: '€45.00' }] });
    d = closeUnpaid(d, 'washer', now);
    expect(washer().state).toBe('unpaid');
    d = markPaid(d, 'washer', 'card', 45, now);
    expect(washer()).toMatchObject({ state: 'paid', reminders: [] });
  });

  it('keeps a closed job with a follow-up due tomorrow and tells the summary which jobs wait', () => {
    let d = markPaid(directory(), 'future', 'cash', 20, new Date(2026, 10, 27));
    d = updateJob(d, 'future', (j) => ({ ...j, followUp: { date: '2026-12-01', reason: 'Check the seal', origin: 'manual' } }));
    const row = dayPlan(d, today, none).find((r) => r.job.id === 'future')!;
    expect(row.reminders).toEqual([{ kind: 'next', date: '2026-12-01', reason: 'Check the seal', tomorrow: true }]);
    const facts = dayFacts(d, today, 0, [row.job]).join('\n');
    expect(facts).toContain('Own jobs waiting for a network reply: 1 (Brevaro Duo 2).');
    expect(facts).not.toMatch(/Nora|Sample Street|12B/);
  });
});
