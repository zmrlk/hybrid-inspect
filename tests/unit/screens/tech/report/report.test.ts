import { expect, it } from 'vitest';
import type { BackofficeDeps } from '../../../../../src/ai/backoffice/backoffice';
import { replyOutcome, templateSummary, visitSummary } from '../../../../../src/screens/tech/report/report';

const facts = { device: 'Velqorvex WV-7', serial: 'WV7-25-04417', fault: 'Does not drain, E21',
  outcome: 'On-site repair · Empty the drum and clean the drain filter', payment: 'Paid · Card · €45.00' };
const model = (summary: unknown, inferenceSource = 'on_device'): BackofficeDeps => ({
  prepare: async () => {},
  model: () => ({ generateContent: async () => ({ response: { inferenceSource, text: () => JSON.stringify({ summary }) } }) }) as unknown as ReturnType<NonNullable<BackofficeDeps['model']>>,
});

it('reads the action or the STOP from a network reply without its citations', () => {
  expect(replyOutcome('On-site repair · Empty the drum\nVelqorvex WV-7 service manual · p. 14 — E21: empty the drum.')).toBe('On-site repair · Empty the drum');
  expect(replyOutcome('STOP\nDo not touch the machine.\nWV-7 service manual · p. 6 — Water near the socket.')).toBe('STOP · Do not touch the machine.');
});

it('labels an on-device summary on_device and falls back to the template otherwise', async () => {
  const written = 'Your washer drains again after we cleaned the filter. You paid €45.00 by card.';
  expect(await visitSummary(facts, model(written))).toMatchObject({ origin: 'on_device', data: written });
  for (const deps of [model(written, 'in_cloud'), model('We charged €90.'), model('')]) {
    expect(await visitSummary(facts, deps)).toMatchObject({ origin: 'manual', data: templateSummary(facts) });
  }
});

it('leaves out an empty fault from the template', () => {
  expect(templateSummary({ ...facts, fault: '', outcome: '' })).toBe('Velqorvex WV-7. Paid · Card · €45.00.');
});
