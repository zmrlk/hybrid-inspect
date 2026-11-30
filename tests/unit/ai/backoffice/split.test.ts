import { expect, it } from 'vitest';
import { emptySplit, splitNote, technicalCard, withSplit } from '../../../../src/ai/backoffice/split';
import type { BackofficeDeps } from '../../../../src/ai/backoffice/backoffice';

const facts = { equipment: 'AW-9', symptom: 'E2', workDone: 'Replaced sensor', address: '12 Example Lane',
  phone: '+00 555 0142', amount: '83 EUR', payment: 'Unpaid' };
const note = Object.values(facts).join('. ');
const answer = (data: unknown, inferenceSource = 'on_device'): BackofficeDeps => ({
  prepare: async () => {},
  model: () => ({ generateContent: async () => ({ response: { inferenceSource, text: () => JSON.stringify(data) } }) }) as unknown as ReturnType<NonNullable<BackofficeDeps['model']>>,
});

it('keeps only source excerpts and requires on-device inference', async () => {
  expect(await splitNote(note, answer(facts))).toMatchObject({ origin: 'on_device', data: facts });
  for (const deps of [answer(facts, 'in_cloud'), answer({ ...facts, amount: '89 EUR' }), answer(null)]) {
    expect(await splitNote(note, deps)).toMatchObject({ origin: 'manual', data: emptySplit });
  }
});

it('projects only the reviewed technical fields and refuses known private values or contact patterns', () => {
  expect(technicalCard(facts, [])).toEqual({ equipment: 'AW-9', symptom: 'E2', workDone: 'Replaced sensor',
    serialNumber: null, nextStep: null, severity: null });
  for (const unsafe of [facts.address, facts.phone, facts.amount, facts.payment, 'Ana Sample', 'contact@example.invalid']) {
    expect(technicalCard({ ...facts, workDone: 'Called ' + unsafe }, ['Ana Sample'])).toBeNull();
  }
});

it('keeps the registered device, serial and chosen action when the split fills the card', () => {
  const current = { equipment: 'WV-7', serialNumber: 'WV7-25-04417', symptom: 'E21', workDone: null,
    nextStep: 'Empty the drum and clean the drain filter', severity: null };
  const reviewed = { equipment: 'washer in the kitchen', symptom: 'Water left in the drum', workDone: 'Drained the drum',
    serialNumber: null, nextStep: null, severity: null };
  expect(withSplit(current, reviewed, true)).toEqual({ ...current, symptom: 'Water left in the drum', workDone: 'Drained the drum' });
  expect(withSplit({ ...current, equipment: null }, reviewed, true).equipment).toBe('washer in the kitchen');
  expect(withSplit(current, { ...reviewed, symptom: null }, false)).toMatchObject({ equipment: 'washer in the kitchen', symptom: 'E21' });
});
