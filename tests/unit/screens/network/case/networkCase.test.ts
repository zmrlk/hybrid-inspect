import { createHash, webcrypto } from 'node:crypto';
import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppSession } from '../../../../../src/app/context.svelte';
import { manualDraft, type ReplyDraft } from '../../../../../src/ai/reply-draft/reply';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import { DEFAULT_ROLES, type Message, type RoleId } from '../../../../../src/domain';
import { openNetworkCase } from '../../../../../src/screens/network/case/networkCase';

const shared = DEMO_SEED.cases![0];
const other = DEMO_SEED.cases![1];
const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  vi.unstubAllGlobals();
});

function setup(roleId: RoleId = 'net_support') {
  const repo = createMemoryRepository(crypto.randomUUID(), { cases: [shared, other] });
  cleanups.push(repo.close);
  const role = DEFAULT_ROLES.find(r => r.id === roleId)!;
  const session = { uid: 'staff_1', role, can: p => !p || role.permissions.includes(p) } as AppSession;
  return { repo, activeCaseId: shared.id, session };
}

function observe(app: ReturnType<typeof setup>, generate?: Parameters<typeof openNetworkCase>[1]) {
  const review = openNetworkCase(app, generate);
  cleanups.push(review.dispose);
  return review;
}

const message = (id: string, caseId: string, at: string): Message => ({
  id, caseId, at, from: { role: 'technician', id: 'tech_01' }, draftOrigin: null, text: id, kind: 'text',
});

describe('network case', () => {
  it('shows only the selected approved case, its matching image and its ordered conversation', async () => {
    const app = setup();
    vi.stubGlobal('crypto', webcrypto);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const image = { jpeg, width: 1, height: 1, sha256: createHash('sha256').update(jpeg).digest('hex') };
    const approved = { ...shared, payload: { ...shared.payload, imageStored: true, imageSha256: image.sha256 } };
    await app.repo.put('cases', approved);
    const photo = vi.spyOn(app.repo, 'getCaseImage').mockResolvedValue(image);
    for (const m of [
      message('later', shared.id, '2026-11-27T15:00:00Z'),
      message('foreign', other.id, '2026-11-27T14:00:00Z'),
      message('earlier', shared.id, '2026-11-27T13:00:00Z'),
    ]) await app.repo.put('messages', m);
    const review = observe(app);
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    expect(photo).toHaveBeenCalledWith(shared.id);
    expect(get(review).shared).toEqual(approved);
    await vi.waitFor(() => expect(get(review).image).toEqual(image));
    expect(get(review).messages.map(m => m.id)).toEqual(['earlier', 'later']);
    await app.repo.remove('cases', shared.id);
    expect(get(review)).toMatchObject({ shared: null, messages: [], image: null, reply: 'closed' });
  });

  it('keeps a missing case and its orphaned conversation private, and denies unauthorized roles before reading', async () => {
    const app = setup();
    await app.repo.remove('cases', shared.id);
    const threads = vi.spyOn(app.repo, 'subscribe');
    const review = observe(app);
    await vi.waitFor(() => expect(get(review).status).toBe('unavailable'));
    expect(threads).not.toHaveBeenCalled();
    const technician = setup('technician');
    const read = vi.spyOn(technician.repo, 'get');
    expect(get(observe(technician)).status).toBe('unavailable');
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps the card visible without an approved image and a read-only role cannot generate or send', async () => {
    const app = setup('net_warehouse');
    vi.stubGlobal('crypto', webcrypto);
    const generate = vi.fn();
    vi.spyOn(app.repo, 'getCaseImage').mockResolvedValue({
      jpeg: new Uint8Array([9]), width: 1, height: 1, sha256: shared.payload.imageSha256,
    });
    const review = observe(app, generate);
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    await review.start(true);
    expect(generate).not.toHaveBeenCalled();
    expect(get(review)).toMatchObject({ status: 'available', image: null, reply: 'closed' });
  });

  it('keeps the first keystroke of a manual reply', async () => {
    const review = observe(setup());
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    void review.start();
    review.edit('P');
    expect(get(review)).toMatchObject({ reply: 'editing', text: 'P', origin: 'manual' });
  });

  it('filters edits before sending and sends the approved text once with the original model source', async () => {
    const app = setup();
    const order = DEMO_SEED.workOrders!.find(o => o.id === shared.workOrderId)!;
    await app.repo.put('workOrders', { ...order, site: { addressLine: '20 Example Lane', postalCode: '00-001', city: 'Sampleton', contactPhone: null, accessNotes: null, contactName: 'Example Training Contact' } });
    const generate = vi.fn(async () => ({ ...manualDraft(shared.id), text: 'Proposed reply.', draftOrigin: 'in_cloud' as const }));
    const review = observe(app, generate);
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    await review.start(true);
    review.edit('Update for Example Training Contact.');
    await review.approve();
    expect(get(review).notice).toMatch(/Remove/);
    expect(await app.repo.list('messages')).toEqual([]);
    review.edit('Please confirm the device model.');
    await Promise.all([review.approve(), review.approve()]);
    expect(await app.repo.list('messages')).toEqual([expect.objectContaining({
      caseId: shared.id, text: 'Please confirm the device model.', draftOrigin: 'in_cloud',
      from: { role: 'net_support', id: 'staff_1' },
    })]);
  });

  it('ignores a cancelled model response and refuses a send after switching cases', async () => {
    const app = setup();
    let finish!: (draft: ReplyDraft) => void;
    const delayed = new Promise<ReplyDraft>(resolve => { finish = resolve; });
    const review = observe(app, () => delayed);
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    const request = review.start(true);
    review.cancel();
    finish({ ...manualDraft(shared.id), text: 'Discarded draft.' });
    await request;
    expect(get(review)).toMatchObject({ reply: 'closed', text: '' });
    await review.start();
    review.edit('Old case reply.');
    app.activeCaseId = other.id;
    await review.approve();
    expect(await app.repo.list('messages')).toEqual([]);
  });

  it('lets support write manually after a model failure and retry a failed save', async () => {
    const app = setup();
    const review = observe(app, async () => manualDraft(shared.id, 'No model.'));
    await vi.waitFor(() => expect(get(review).threadReady).toBe(true));
    await review.start(true);
    expect(get(review)).toMatchObject({ reply: 'editing', text: '', origin: 'manual' });
    review.edit('Recheck the nameplate.');
    vi.spyOn(app.repo, 'put').mockRejectedValueOnce(new Error('offline'));
    await review.approve();
    expect(get(review)).toMatchObject({ reply: 'editing', text: 'Recheck the nameplate.' });
    await review.approve();
    expect(await app.repo.list('messages', { caseId: shared.id })).toHaveLength(1);
  });
});
