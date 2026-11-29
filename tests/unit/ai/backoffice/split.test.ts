import { expect, it } from 'vitest';
import { emptySplit, splitNote, technicalCard } from '../../../../src/ai/backoffice/split';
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
