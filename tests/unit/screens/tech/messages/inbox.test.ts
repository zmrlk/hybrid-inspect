import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import { caseComposer, caseMessages, caseThumbnails, catalogCodes, previewLine, markCaseRead, technicianCases, unreadMessageCount } from '../../../../../src/screens/tech/messages/inbox';

const actor = { role: 'technician', id: 'tech_01' } as const;
const caseId = 'C-2284';
const createRepo = () => createMemoryRepository('inbox', DEMO_SEED);
let repo: ReturnType<typeof createRepo>;
const composer = (id = caseId, uid = 'uid') => caseComposer(repo, uid, id, actor);

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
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

it('blocks the work order contact when the technician sends a message', async () => {
  const record = (await repo.get('cases', caseId))!;
  const order = (await repo.get('workOrders', record.workOrderId!))!;
  await repo.put('workOrders', { ...order, site: { addressLine: '20 Example Lane', postalCode: '00-001', city: 'Sampleton', contactPhone: null, accessNotes: null, contactName: 'Example Training Contact' } });
  const draft = composer();
  draft.edit('Update for Example Training Contact.');
  await draft.send();
  expect(get(draft).phase).toBe('error');
  expect((await repo.list('messages', { caseId })).some(m => m.text.includes('Example Training Contact'))).toBe(false);
});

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

const settle = () => new Promise((resolve) => setTimeout(resolve));

async function watchUnread(uid: string, technicianId: string | null = actor.id) {
  let value = -1;
  const stop = unreadMessageCount(repo, uid, technicianId).subscribe((count) => { value = count; });
  await settle();
  return { get value() { return value; }, stop };
}

it('counts network messages not opened on this device and clears them when the case is opened', async () => {
  const network = { from: { role: 'net_support', id: 'support' }, kind: 'text', draftOrigin: null } as const;
  const unread = await watchUnread('uid');
  const initial = unread.value;
  await repo.put('messages', { ...network, id: 'm_seeded', caseId, draftOrigin: 'demo_fixture', text: 'Seeded.', at: '2099-01-01T07:00:00Z' });
  await settle();
  expect(unread.value).toBe(initial);
  await repo.put('messages', { ...network, id: 'm_new', caseId, text: 'Send the reading.', at: '2099-01-01T08:00:00Z' });
  await repo.put('messages', { ...network, id: 'm_own', caseId, from: actor, text: 'Done.', at: '2099-01-01T08:01:00Z' });
  await repo.put('messages', { ...network, id: 'm_foreign', caseId: 'not_my_case', text: 'Other.', at: '2099-01-01T08:02:00Z' });
  await settle();
  expect(unread.value).toBe(initial + 1);
  markCaseRead(repo, 'uid', caseId, await repo.list('messages', { caseId }));
  const afterOpen = unread.value;
  expect(afterOpen).toBeLessThan(initial + 1);
  const other = await watchUnread('other_uid');
  expect(other.value).toBe(initial + 1);
  const none = await watchUnread('uid', null);
  expect(none.value).toBe(0);
  await repo.put('messages', { ...network, id: 'm_later', caseId, text: 'One more.', at: '2099-01-01T09:00:00Z' });
  await settle();
  expect(unread.value).toBe(afterOpen + 1);
  for (const watcher of [unread, other, none]) watcher.stop();
});

it('keeps the read state on the device across a new repository instance', async () => {
  markCaseRead(repo, 'uid', caseId, await repo.list('messages', { caseId }));
  const before = await watchUnread('uid');
  before.stop();
  expect(Object.keys(localStorage).filter((key) => key.startsWith('redactbay:read:'))).toHaveLength(1);
  repo.close();
  repo = createRepo();
  const after = await watchUnread('uid');
  expect(after.value).toBe(before.value);
  after.stop();
});

it('maps catalog field actions and stop rules to their short codes', async () => {
  let codes: ReadonlyMap<string, string> = new Map();
  const stop = catalogCodes(repo).subscribe((value) => { codes = value; });
  await settle();
  expect(codes.get('fa_aw9_clean_hx')).toBe('FA-104');
  expect([...codes.values()]).toContain('SR-04');
  expect([...codes.values()]).not.toContain('');
  stop();
});

it.each([
  ['Clean the outdoor heat exchanger and check the fan; allowed for your authorization.', 'Clean the outdoor heat exchanger and check the fan'],
  ['Stop: scorch marks point to dry running. No on-site steps.', 'Stop: scorch marks point to dry running'],
  ['Rinse the outdoor coil at low pressure and wait until the reading settles, then verify ΔT drops below 8.0 K', 'Rinse the outdoor coil at low pressure and wait until the reading settles, then…'],
  ['Order the replacement impeller for the pump housing from the van stock as part HX-IMP-850 before the visit', 'Order the replacement impeller for the pump housing from the van stock as…'],
])('shortens a summary to its first clause without splitting numbers: %s', (text, preview) => {
  expect(previewLine(text)).toBe(preview);
  expect(previewLine(text).length).toBeLessThanOrEqual(80);
});

it('turns stored masked images into object URLs and releases them on unsubscribe', async () => {
  const create = vi.fn((blob: Blob) => 'blob:' + blob.size);
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const image = { jpeg: new Uint8Array([1, 2, 3]), width: 1, height: 1, sha256: 'a'.repeat(64) };
  const stub = { getCaseImage: async (id: string) => (id === 'with_image' ? image : null) } as unknown as typeof repo;
  let urls: ReadonlyMap<string, string> = new Map();
  const stop = caseThumbnails(stub, ['with_image', 'without_image']).subscribe((value) => { urls = value; });
  await settle();
  expect([...urls]).toEqual([['with_image', 'blob:3']]);
  stop();
  expect(revoke).toHaveBeenCalledWith('blob:3');
});
