import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppSession } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../../../src/data/memory/seed';
import { DEFAULT_ROLES, type FieldAction, type RoleId } from '../../../../../src/domain';
import { approvalBlock, openLibrary } from '../../../../../src/screens/network/library/library';

const seed = buildExampleSeed();
const approved = seed.fieldActions!.find(a => a.displayCode === 'FA-104')!;
const draft: FieldAction = {
  ...approved, id: 'fa_aw9_eev', displayCode: 'FA-109', title: 'Check expansion valve EEV',
  status: 'ai_draft', approvedBy: null, draftedBy: { origin: 'in_cloud', at: '2026-11-28T10:00:00Z' },
};
const proposed = seed.docLibrary!.find(d => d.status === 'proposed')!;

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  vi.unstubAllGlobals();
});

async function setup(roleId: RoleId = 'net_knowledge', extra: FieldAction[] = [draft]) {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync('public' + url)));
  vi.stubGlobal('crypto', webcrypto);
  const repo = createMemoryRepository(crypto.randomUUID(), { ...seed, fieldActions: [...seed.fieldActions!, ...extra] });
  cleanups.push(repo.close);
  const role = DEFAULT_ROLES.find(r => r.id === roleId)!;
  const membership = { uid: 'eng_1', roleIds: [roleId], technicianId: null, networkId: 'net_aurel' };
  const session = { uid: 'eng_1', role, membership, can: p => !p || role.permissions.includes(p) } as AppSession;
  const library = openLibrary({ repo, session });
  cleanups.push(library.dispose);
  await vi.waitFor(() => expect(get(library).ready).toBe(true));
  return { repo, library };
}

describe('network library', () => {
  it('releases a cited draft to the field catalogue with its audit entry', async () => {
    const { repo, library } = await setup();
    await library.approve(draft, get(library));
    const saved = await repo.get('fieldActions', draft.id);
    expect(saved?.status).toBe('approved');
    expect(saved?.approvedBy?.engineerId).toBe('eng_1');
    expect((await repo.get('auditEvents', `${draft.id}__approved`))?.action).toBe('fieldaction.approved');
  });

  it('rejects a real passage attributed to the wrong numbered page before recording approval', async () => {
    const { repo, library } = await setup();
    await expect(library.approve({ ...draft, source: { ...draft.source, pdfPage: 1 } }, get(library))).rejects.toThrow();
    expect((await repo.get('fieldActions', draft.id))?.status).toBe('ai_draft');
    expect(await repo.get('auditEvents', draft.id + '__approved')).toBeNull();
  });

  it('keeps a draft without a quote or with an unverified source out of the catalogue', async () => {
    const { library } = await setup();
    const view = get(library);
    const noQuote = { ...draft, source: { ...draft.source, quote: ' ' } };
    const outside = { ...draft, source: { ...draft.source, docId: proposed.id, url: proposed.url } };
    expect(await approvalBlock(noQuote, view.docs, view.packs, 'net_aurel')).toMatch(/quotes no manual page/);
    expect(await approvalBlock(outside, view.docs, view.packs, 'net_aurel')).toMatch(/is not a verified library document/);
    await expect(library.approve(noQuote, view)).rejects.toThrow();
  });

  it('refuses publication by technical support and of a withdrawn action', async () => {
    const support = await setup('net_support');
    await expect(support.library.approve(draft, get(support.library))).rejects.toThrow(/fieldaction.approve/);
    expect((await support.repo.get('fieldActions', draft.id))?.status).toBe('ai_draft');

    const { repo, library } = await setup();
    await library.withdraw(draft);
    const withdrawn = (await repo.get('fieldActions', draft.id))!;
    expect(withdrawn.status).toBe('withdrawn');
    await expect(library.approve(withdrawn, get(library))).rejects.toThrow(/withdrawn/);
  });

  it('verifies a proposed document and names its proposer', async () => {
    const { repo, library } = await setup();
    await vi.waitFor(() => expect(get(library).proposers.get(proposed.proposedBy.id)).toBeTruthy());
    await library.verify(proposed);
    const saved = await repo.get('docLibrary', proposed.id);
    expect(saved).toMatchObject({ status: 'verified', source: 'library', verifiedBy: { id: 'eng_1' } });
  });
});
