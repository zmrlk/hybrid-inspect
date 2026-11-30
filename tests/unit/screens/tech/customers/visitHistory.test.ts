import { describe, expect, it } from 'vitest';
import type { SharedCase } from '../../../../../src/domain';
import type { Job } from '../../../../../src/screens/tech/customers/directory';
import { visitLine } from '../../../../../src/screens/tech/customers/visitHistory';

const entry = { visitId: 'job_1', date: '2026-11-30', summary: 'WV-7 · Paid · Card · €45.00' };
const job = {
  id: 'job_1', customerId: 'c1', kind: 'work_order', device: 'WV-7', fault: '', scheduledAt: null, caseId: 'case_1',
  createdAt: '2026-11-30T15:00:00Z', note: '', noteOrigin: null, quote: [], quoteOrigin: null, followUp: null,
  payment: { status: 'paid', method: 'card', amountEur: 45, paidAt: '2026-11-30T16:00:00Z' }, closedAt: '2026-11-30T16:00:00Z',
} satisfies Job;
const record = (kind: 'fix_on_site' | 'stop', summary: string) => ({
  id: 'case_1', payload: { card: { symptom: 'E21', nextStep: null } }, decision: { kind, summary },
}) as unknown as SharedCase;

describe('visit history line', () => {
  it('names the fault, the network outcome and the payment', () => {
    expect(visitLine(entry, job, record('fix_on_site', 'Empty the drum and clean the drain filter')))
      .toBe('WV-7 · E21 · Empty the drum and clean the drain filter · Paid · Card · €45.00');
  });

  it('marks a stop decision', () => {
    expect(visitLine(entry, job, record('stop', 'Do not touch the machine.')))
      .toBe('WV-7 · E21 · STOP · Do not touch the machine. · Paid · Card · €45.00');
  });

  it('keeps the stored summary when the job is not on this device', () => {
    expect(visitLine(entry, undefined, undefined)).toBe(entry.summary);
  });
});
