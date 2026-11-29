import { describe, expect, it } from 'vitest';
import { DraftStoreError, filterReview, materialHash, openDraftStore } from '../../../src/lib/drafts/activeCaseDraft';
import type { ActiveCaseDraft } from '../../../src/domain';
import { fakeIndexedDb } from './fakeIndexedDb';
import type { LocalReview } from '../../../src/lib/contracts';

const card = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };

describe('stored review', () => {
  it('keeps the kind of a finding but not the value read from the photo', () => {
    const review: LocalReview = {
      photoCheck: 'OK', privacy: 'PERSONAL_DATA', card,
      findings: [{ kind: 'phone_number', description: 'Sticker with +48 600 000 000 and Jan Testowy', cell: 'top' }],
    };
    const stored = filterReview(review)!;
    expect(stored.findings[0]).toEqual({ kind: 'phone_number', description: 'Sticker with [hidden] and [hidden]', cell: 'top' });
    expect(JSON.stringify(stored)).not.toMatch(/600|Testowy/);
    expect(review.findings[0].description).toContain('600');
  });

  it('stores no review when there is none', () => {
    expect(filterReview(null)).toBeNull();
  });
});

describe('material hash', () => {
  const base = {
    rawPhoto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), note: 'Fan noise', masks: [],
    card, review: null, maskedExport: null, site: null, deviceId: null, visitId: null, workOrderId: null,
  };

  it('is stable for the same photo, note and masks', async () => {
    expect(await materialHash(base)).toBe(await materialHash({ ...base, rawPhoto: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) }));
  });

  it('changes when anything the approval covers changes', async () => {
    const h = await materialHash(base);
    expect(await materialHash({ ...base, rawPhoto: new Blob([new Uint8Array([1, 2, 4])], { type: 'image/jpeg' }) })).not.toBe(h);
    expect(await materialHash({ ...base, note: 'Fan noise.' })).not.toBe(h);
    expect(await materialHash({ ...base, masks: [{ x: 0, y: 0, width: 1, height: 1 }] })).not.toBe(h);
    expect(await materialHash({ ...base, rawPhoto: null })).not.toBe(h);
    expect(await materialHash({ ...base, card: { ...card, serialNumber: 'AW9-25-2210' } })).not.toBe(h);
    expect(await materialHash({ ...base, maskedExport: new Blob([new Uint8Array([9])], { type: 'image/jpeg' }) })).not.toBe(h);
    const review: LocalReview = { photoCheck: 'OK', privacy: 'CLEAN', findings: [], card };
    expect(await materialHash({ ...base, review })).not.toBe(h);
    expect(await materialHash({ ...base, deviceId: 'dev_hp_0001' })).not.toBe(h);
    expect(await materialHash({ ...base, visitId: 'visit_hp_0001' })).not.toBe(h);
  });
});

describe('draft store', () => {
  const draft = (note: string): ActiveCaseDraft => ({
    id: 'case_1', workOrderId: null, visitId: null, deviceId: null, rawPhoto: null, note, masks: [], review: null,
    maskedExport: null, card, site: null, startedAt: '2026-11-27T20:00:00Z', updatedAt: '2026-11-27T20:00:00Z',
  });

  it('withdraws the approval in the same save that changes the approved note', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    expect(await store.save(draft('Fan noise'))).toEqual({ approvalRevoked: false });
    await store.approve('case_1');
    expect(await store.isApproved('case_1')).toBe(true);
    expect(await store.save({ ...draft('Fan noise'), updatedAt: '2026-11-27T20:05:00Z' })).toEqual({ approvalRevoked: false });
    expect(await store.isApproved('case_1')).toBe(true);
    expect(await store.save(draft('Fan noise, customer 600 000 000'))).toEqual({ approvalRevoked: true });
    expect(await store.isApproved('case_1')).toBe(false);
  });

  it('withdraws the approval when the nameplate model and serial in the card are corrected', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    const read = { ...draft('Fan noise'), card: { ...card, equipment: 'Tavmelby AW-9', serialNumber: 'AW9-25-2210' } };
    await store.save(read);
    await store.approve('case_1');
    const corrected = { ...read, card: { ...read.card, equipment: 'Tavmelby AW-12', serialNumber: 'AW12-25-0042' }, updatedAt: '2026-11-27T20:06:00Z' };
    expect(await store.save(corrected)).toEqual({ approvalRevoked: true });
    expect(await store.isApproved('case_1')).toBe(false);
    expect(await store.countApproved()).toBe(0);
  });

  it('withdraws the approval when the case moves to another device or visit', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    await store.save(draft('Fan noise'));
    await store.approve('case_1');
    expect(await store.save({ ...draft('Fan noise'), deviceId: 'dev_hp_0002' })).toEqual({ approvalRevoked: true });
    expect(await store.isApproved('case_1')).toBe(false);
  });

  it('withdraws the approval when only the card changes', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    await store.save(draft('Fan noise'));
    await store.approve('case_1');
    expect(await store.save({ ...draft('Fan noise'), card: { ...card, serialNumber: 'AW9-25-2210' } })).toEqual({ approvalRevoked: true });
    expect(await store.isApproved('case_1')).toBe(false);
  });

  it('binds consent to the reviewed material and withdraws only the matching receipt', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    const reviewed = draft('Fan noise');
    const edited = draft('Coil noise');
    await store.save(edited);
    await expect(store.approve(reviewed.id, { draft: reviewed, id: 'first' })).rejects.toThrow(DraftStoreError);
    await store.approve(edited.id, { draft: edited, id: 'second' });
    await store.withdraw(edited.id, 'first');
    expect(await store.isApproved(edited.id, 'second')).toBe(true);
    await store.withdraw(edited.id, 'second');
    expect(await store.isApproved(edited.id)).toBe(false);
    store.close();
  });

  it('counts only approved drafts and tells subscribers after every write', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    const seen: number[] = [];
    const off = store.subscribe(() => void store.countApproved().then((n) => seen.push(n)));
    await store.save(draft('a'));
    await store.save({ ...draft('b'), id: 'case_2' });
    await store.approve('case_2');
    await store.remove('case_2');
    await new Promise((r) => setTimeout(r));
    expect(seen).toEqual([0, 0, 1, 0]);
    off();
    await store.approve('case_1');
    expect(await store.countApproved()).toBe(1);
    expect(seen).toHaveLength(4);
  });

  it('removes a sent draft only when nobody changed it meanwhile', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    const sent = draft('Fan noise');
    await store.save(sent);
    await store.approve('case_1');
    const edited = { ...sent, card: { ...card, serialNumber: 'AW9-25-2210' }, updatedAt: '2026-11-27T20:06:00Z' };
    await store.save(edited);
    expect(await store.removeIfUnchanged(sent)).toBe(false);
    expect(await store.load('case_1')).not.toBeNull();
    expect(await store.removeIfUnchanged({ ...edited, updatedAt: '2026-11-27T20:07:00Z' })).toBe(false);
    expect(await store.removeIfUnchanged(edited)).toBe(true);
    expect(await store.load('case_1')).toBeNull();
    expect(await store.removeIfUnchanged(edited)).toBe(false);
  });

  it('refuses to approve a draft that does not exist and writes nothing', async () => {
    const store = await openDraftStore(fakeIndexedDb(), 'drafts');
    await expect(store.approve('missing')).rejects.toThrow(DraftStoreError);
    expect(await store.load('missing')).toBeNull();
  });
});
