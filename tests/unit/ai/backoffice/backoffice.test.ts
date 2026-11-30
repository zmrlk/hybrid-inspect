import { describe, expect, it, vi } from 'vitest';
import {
  type BackofficeDeps, CATALOG, assertNumbersFrom, draftCustomerMessage, draftNote, priceLines, quoteFromCatalog, suggestFollowUp, summarizeDay, validFollowUpDate,
} from '../../../../src/ai/backoffice/backoffice';

const local = (answer: unknown, inferenceSource = 'on_device') => {
  const calls = vi.fn(() => ({ generateContent: vi.fn(async () => ({ response: { text: () => JSON.stringify(answer), inferenceSource } })) }));
  return { prepare: async () => {}, model: calls as unknown as BackofficeDeps['model'], calls };
};
const noModel = { prepare: async () => {}, model: () => { throw new Error('This browser has no on-device LanguageModel API (Chrome with Gemini Nano required).'); } };

const note = { device: 'Tavmelby AW-9 heat pump', fault: 'No hot water, error E2.', card: { equipment: 'Tavmelby AW-9', serialNumber: 'AW9-25-1182', symptom: 'Flow sensor reads open circuit', workDone: 'Replaced flow sensor', nextStep: null }, jottings: '' };

describe('on-device back office', () => {
  it('drafts the visit note on device and keeps the origin from inferenceSource', async () => {
    const deps = local({ note: 'Tavmelby AW-9: error E2, flow sensor replaced.' });
    const run = await draftNote(note, deps);
    expect(run).toMatchObject({ origin: 'on_device', error: null, data: 'Tavmelby AW-9: error E2, flow sensor replaced.' });
    const prompt = JSON.stringify(deps.calls.mock.results[0].value.generateContent.mock.calls[0]);
    expect(prompt).toContain('AW9-25-1182');
  });

  it('falls back to a note built from the card when the model is missing, answers from the cloud or invents figures', async () => {
    for (const deps of [noModel, local({ note: 'ok' }, 'in_cloud'), local({ note: 'Replaced sensor, charged 250 EUR.' }), local({ nope: 1 })]) {
      const run = await draftNote(note, deps);
      expect(run.origin).toBe('manual');
      expect(run.error).toBeTruthy();
      expect(run.data).toContain('Work done: Replaced flow sensor');
    }
  });

  it('prices a quote only from the catalog: unknown ids dropped, quantities clamped, duplicates merged', async () => {
    const run = await quoteFromCatalog({ device: 'x', fault: 'y', note: '' }, local({ lines: [
      { id: 'fee_callout', qty: 1 }, { id: 'labour_hour', qty: 40 }, { id: 'made_up', qty: 1 }, { id: 'fee_callout', qty: 3 }, { id: 'hp_temp_sensor', qty: 0, price: 1 },
    ] }));
    expect(run.origin).toBe('on_device');
    expect(run.data).toEqual([
      { itemId: 'fee_callout', label: 'Call-out fee', qty: 1, unitEur: 45 },
      { itemId: 'labour_hour', label: 'Labour, per hour', qty: 10, unitEur: 60 },
      { itemId: 'hp_temp_sensor', label: 'Heat pump flow temperature sensor', qty: 1, unitEur: 54 },
    ]);
    expect((await quoteFromCatalog({ device: 'x', fault: 'y', note: '' }, noModel)).data).toEqual([]);
    expect(priceLines([{ id: 'fee_callout', qty: Number.NaN }])[0].qty).toBe(1);
    expect(CATALOG.every((c) => c.unitEur > 0)).toBe(true);
  });

  it('accepts a follow-up only as a future day within a year', async () => {
    expect((await suggestFollowUp('Bring the sensor on Thursday', '2026-11-29', local({ needed: true, weekday: 'Thursday', days: null, reason: 'Bring sensor' }))).data)
      .toEqual({ date: '2026-12-03', reason: 'Bring sensor' });
    expect((await suggestFollowUp('All fixed', '2026-11-29', local({ needed: false, weekday: null, days: null, reason: '' }))).data).toBeNull();
    expect((await suggestFollowUp('come back', '2026-11-29', local({ needed: true, weekday: null, days: null, reason: 'x' }))).data?.date).toBe('2026-12-06');
    expect((await suggestFollowUp('in 3 days', '2026-11-29', local({ needed: true, weekday: null, days: 3, reason: 'x' }))).data?.date).toBe('2026-12-02');
    expect((await suggestFollowUp('x', '2026-11-29', local({ needed: 'yes' }))).data).toBeNull();
    for (const bad of ['2026-11-29', '2026-02-30', '29.12.2026', '2028-01-01']) expect(validFollowUpDate(bad, '2026-11-29')).toBe(false);
    expect(validFollowUpDate('2026-11-30', '2026-11-29')).toBe(true);
  });

  it('summarizes the day only with figures from the facts, otherwise shows the facts', async () => {
    const facts = ['Unpaid jobs: 1, €140.00 owed.', 'Follow-ups due: 0.'];
    expect((await summarizeDay(facts, local({ summary: 'One job is unpaid: €140 owed.' }))).origin).toBe('on_device');
    const invented = await summarizeDay(facts, local({ summary: 'Two jobs unpaid, €300 owed.' }));
    expect(invented).toMatchObject({ origin: 'manual', data: facts.join(' ') });
    expect(() => assertNumbersFrom('E2 at 14:30', 'error E2 at 14:30')).not.toThrow();
  });

  it('drafts the customer message on device only with the job figures, otherwise sends back the code version', async () => {
    const facts = ['Hello Nora,', 'today we serviced your WV-7: drain filter cleaned.', 'Payment received: €45.00.', 'Next visit: 2026-12-07 (check the pump).'];
    const deps = local({ message: 'Hello Nora, the WV-7 drain filter is clean. We received €45.00. See you on 2026-12-07.' });
    const run = await draftCustomerMessage(facts, 'English', deps);
    expect(run).toMatchObject({ origin: 'on_device', error: null });
    expect(JSON.stringify(deps.calls.mock.results[0].value.generateContent.mock.calls[0])).toContain('in English');
    for (const fallback of [noModel, local({ message: 'We received €60.00.' }), local({ message: 'ok' }, 'in_cloud'), local({ message: '' })]) {
      expect(await draftCustomerMessage(facts, 'Polish', fallback)).toMatchObject({ origin: 'manual', data: facts.join(' ') });
    }
  });
});

describe('follow-up calendar', () => {
  it('resolves weekdays and day counts in code, never on the same day', async () => {
    const { resolveFollowUpDate } = await import('../../../../src/ai/backoffice/backoffice');
    expect(resolveFollowUpDate('2026-11-29', { weekday: 'Thursday', days: null })).toBe('2026-12-03');
    expect(resolveFollowUpDate('2026-12-03', { weekday: 'Thursday', days: null })).toBe('2026-12-10');
    expect(resolveFollowUpDate('2026-11-29', { weekday: 'Funday', days: 400 })).toBe('2026-12-06');
    expect(resolveFollowUpDate('2026-12-31', { weekday: null, days: 1 })).toBe('2027-01-01');
  });
});
