import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import { caseComposer, caseMessages, technicianCases } from '../../../../../src/screens/tech/messages/inbox';

const actor = { role: 'technician', id: 'tech_01' } as const;
const caseId = 'C-2284';
const createRepo = () => createMemoryRepository('inbox', DEMO_SEED);
let repo: ReturnType<typeof createRepo>;
const composer = (id = caseId, uid = 'uid') => caseComposer(repo, uid, id, actor);

beforeEach(() => {
  sessionStorage.clear();
  repo = createRepo();
});
afterEach(() => {
  repo.close();
  vi.restoreAllMocks();
});

it('lists only approved cases of this technician and follows network events for one case', async () => {
  const cases = vi.fn();
  const messages = vi.fn();
  const stopCases = technicianCases(repo, actor.id).subscribe(cases);
  const stopMessages = caseMessages(repo, caseId).subscribe(messages);
  await Promise.resolve();
  expect(cases.mock.lastCall?.[0].map((c: { id: string }) => c.id)).toEqual(['C-2290', 'C-2291', 'C-2288', caseId]);
  expect(get(technicianCases(repo, null))).toEqual([]);
  const event = { caseId, id: 'm_request', from: { role: 'net_support', id: 'support' }, kind: 'info_request',
    text: 'Attach the pressure reading.', at: '2026-11-27T18:00:00.100Z', draftOrigin: null } as const;
  await repo.put('messages', event);
  await repo.put('messages', { ...event, id: 'm_status', kind: 'status', at: '2026-11-27T18:00:00Z' });
  const added = messages.mock.lastCall?.[0].filter((m: { id: string }) => m.id.startsWith('m_'));
  expect(added.map((m: { kind: string }) => m.kind)).toEqual(['status', 'info_request']);
  messages.mockClear();
  await repo.put('messages', { ...event, id: 'm_other', caseId: 'other' });
  expect(messages).not.toHaveBeenCalled();
  stopMessages();
  stopCases();
  await repo.put('messages', { ...event, id: 'm_late' });
  expect(messages).not.toHaveBeenCalled();
});

it.each(['tech@example.invalid', '+1 555 010 1234', '10 Example Street', ' ', 'x'.repeat(1201)])(
  'rejects an invalid reply before it reaches the repository', async (text) => {
    const save = vi.spyOn(repo, 'put');
    const draft = composer();
    draft.edit(text);
    await draft.send();
    expect(get(draft)).toMatchObject({ text, phase: 'error' });
    expect(save).not.toHaveBeenCalled();
  },
);

it('keeps an offline draft after reopening and isolates it by case, author and sandbox', async () => {
  const seeded = (await repo.list('messages', { caseId })).length;
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  composer().edit('Recheck the inlet.');
  await composer().send();
  expect(get(composer()).error).toMatch(/offline/);
  expect(get(composer('other')).text).toBe('');
  expect(get(composer(caseId, 'other_uid')).text).toBe('');
  const other = createMemoryRepository('other');
  expect(get(caseComposer(other, 'uid', caseId, actor)).text).toBe('');
  other.close();
  repo.close();
  repo = createRepo();
  expect(get(composer()).text).toBe('Recheck the inlet.');
  expect(await repo.list('messages', { caseId })).toHaveLength(seeded);
  online.mockReturnValue(true);
  await composer().send();
  expect(get(composer()).phase).toBe('sent');
  const sent = (await repo.list('messages', { caseId })).filter((message) => message.draftOrigin === 'manual');
  expect(sent).toMatchObject([{ text: 'Recheck the inlet.', from: actor }]);
  expect(sessionStorage.length).toBe(0);
});

it('retries with the original message identity after a write error and ignores a second submit in flight', async () => {
  const save = vi.spyOn(repo, 'put').mockRejectedValueOnce(new Error('write failed'));
  const first = composer();
  first.edit('Fan checked.');
  await first.send();
  expect(get(first)).toMatchObject({ phase: 'error', text: 'Fan checked.' });
  const retry = first.send();
  expect(get(composer()).phase).toBe('sending');
  composer().edit('Duplicate edit');
  await composer().send();
  const other = composer('case_other');
  other.edit('Separate draft');
  await retry;
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  expect(get(other)).toMatchObject({ phase: 'draft', text: 'Separate draft' });
  expect(get(first)).toMatchObject({ phase: 'sent', text: '' });
});
