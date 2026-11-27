import { describe, expect, it, vi } from 'vitest';
import type { FunctionCall } from 'firebase/ai';
import type { ServiceCard, WarrantyVerdict } from '../../../src/lib/contracts';
import {
  dispatchToolCall, findParts, ToolRoundsExceededError, type CatalogPart, type PartsCatalog,
} from '../../../src/lib/cloud/tools';

const rows: CatalogPart[] = [
  { partNumber: 'HX-SEAL-450', name: 'Mechanical seal kit', inStock: 7, priceEur: 86, fits: ['HX-450'] },
  { partNumber: 'HX-SEAL-1200', name: 'Mechanical seal kit', inStock: 4, priceEur: 134, fits: ['HX-1200'] },
  { partNumber: 'HX-FAN-4585', name: 'Motor fan', inStock: 8, priceEur: 36, fits: ['HX-450', 'HX-850'] },
];
const catalog: PartsCatalog = { source: 'demo_fixture', list: async () => rows };

const card: ServiceCard = { equipment: 'HX-1200 pump', serialNumber: 'HX1200-26-0101', symptom: 'Seal leak', workDone: null, nextStep: null, severity: 'MEDIUM' };
const verdict: WarrantyVerdict = {
  status: 'COVERED', reason: 'Leaking seal is covered.', pdfPage: 1, quote: 'A leaking mechanical seal is a covered defect.',
  parts: [], repairSteps: ['Replace the mechanical seal'], missingEvidence: [],
};

const call = (name: string, args: object): FunctionCall => ({ name, args });

/** Each element is the list of function calls the model returns for that turn; [] ends the loop. */
function scriptedChat(turns: FunctionCall[][]) {
  let i = 0;
  const history: unknown[] = [];
  return {
    getHistory: async () => [...history],
    sendMessage: vi.fn(async (message: unknown) => {
      history.push({ role: 'user', parts: message }, { role: 'model', parts: [] });
      const calls = turns[i++] ?? [];
      return { response: { functionCalls: () => (calls.length ? calls : undefined), text: () => 'done' } };
    }),
  } as never;
}

describe('dispatchToolCall', () => {
  it('finds parts that fit the model, whatever its spelling', async () => {
    expect(await dispatchToolCall(call('lookupPart', { query: 'seal', model: 'hx1200' }), catalog))
      .toEqual({ matches: [{ partNumber: 'HX-SEAL-1200', name: 'Mechanical seal kit', fits: ['HX-1200'] }] });
  });

  it('returns stock and price from the catalogue', async () => {
    expect(await dispatchToolCall(call('checkStock', { partNumber: 'HX-FAN-4585' }), catalog))
      .toEqual({ partNumber: 'HX-FAN-4585', name: 'Motor fan', inStock: 8, priceEur: 36 });
  });

  it.each([
    ['an unknown function', call('deleteParts', {}), 'unknown function deleteParts'],
    ['an unknown part', call('checkStock', { partNumber: 'HX-NOPE-1' }), 'unknown part HX-NOPE-1'],
    ['a wrong argument type', call('checkStock', { partNumber: 450 }), 'partNumber must be a string'],
    ['an empty query', call('lookupPart', { query: ' ' }), 'query must be a non-empty string'],
    ['a non-string model', call('lookupPart', { query: 'seal', model: 450 }), 'model must be a string'],
  ])('answers %s with an error the model can read', async (_, c, error) => {
    expect(await dispatchToolCall(c, catalog)).toEqual({ error });
  });
});

describe('findParts', () => {
  it('returns only parts confirmed by checkStock, with the catalogue source', async () => {
    const chat = scriptedChat([
      [call('lookupPart', { query: 'seal', model: 'HX-1200' })],
      [call('checkStock', { partNumber: 'HX-SEAL-1200' }), call('checkStock', { partNumber: 'HX-MADE-UP' })],
      [],
    ]);
    expect(await findParts(card, verdict, chat, catalog)).toMatchObject({
      parts: [{ partNumber: 'HX-SEAL-1200', name: 'Mechanical seal kit', inStock: 4, priceEur: 134 }],
      source: 'demo_fixture',
    });
  });

  it('sends each tool result back to the model', async () => {
    const chat = scriptedChat([[call('checkStock', { partNumber: 'HX-SEAL-1200' })], []]);
    await findParts(card, verdict, chat, catalog);
    const reply = (chat as { sendMessage: ReturnType<typeof vi.fn> }).sendMessage.mock.calls[1][0];
    expect(reply).toEqual([{ type: 'functionResponse', functionResponse: {
      id: undefined, name: 'checkStock', response: { partNumber: 'HX-SEAL-1200', name: 'Mechanical seal kit', inStock: 4, priceEur: 134 },
    } }]);
  });

  it('stops after two rounds of tool calls', async () => {
    const lookup = [call('lookupPart', { query: 'seal' })];
    const chat = scriptedChat([lookup, lookup, lookup]);
    await expect(findParts(card, verdict, chat, catalog)).rejects.toBeInstanceOf(ToolRoundsExceededError);
    expect((chat as { sendMessage: ReturnType<typeof vi.fn> }).sendMessage).toHaveBeenCalledTimes(3);
  });

  it('returns no parts when the model calls no tools', async () => {
    expect(await findParts(card, verdict, scriptedChat([[]]), catalog)).toMatchObject({ parts: [], source: 'demo_fixture' });
  });

  it('counts the bytes of every request, history included', async () => {
    const one = await findParts(card, verdict, scriptedChat([[]]), catalog);
    const two = await findParts(card, verdict, scriptedChat([[call('checkStock', { partNumber: 'HX-SEAL-1200' })], []]), catalog);
    expect(one.bytesSent).toBeGreaterThan(200);
    expect(two.bytesSent).toBeGreaterThan(2 * one.bytesSent);
  });
});
