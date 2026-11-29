import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../../../src/data/memory/seed/records';
import { requestDecision } from '../../../../../src/screens/tech/approve/decision';

const CASE_ID = 'case_hp_0001';

function setup() {
  const seed = buildExampleSeed();
  // The shared case arrives here as it leaves the What leaves screen: approved, without a decision.
  seed.cases = seed.cases!.map(c => (c.id === CASE_ID ? { ...c, decision: null } : c));
  return createMemoryRepository('approve-decision-test', seed);
}

describe('decision after approval', () => {
  let repo: ReturnType<typeof setup>;
  beforeEach(() => {
    repo = setup();
    // Any request from the fixture would be a network call the demo mode promises not to make.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
  });
  afterEach(() => { repo.close(); vi.unstubAllGlobals(); });

  it('stores a labelled fixture decision that passed the catalogue checks', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const decision = await requestDecision(repo, record, null, true);
    expect(decision).toMatchObject({ kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', origin: 'demo_fixture', ms: 0, bytesSent: 0 });
    expect(decision.docAnswer.origin).toBe('demo_fixture');
    expect(decision.docAnswer.citations[0]?.docId).toBe('doc_aw9_manual');
    expect((await repo.get('cases', CASE_ID))?.decision).toEqual(decision);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns the stored decision for the same version without asking again', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const first = await requestDecision(repo, record, null, true);
    expect(await requestDecision(repo, record, null, true)).toEqual(first);
  });

  it('removes legacy STOP citations when reopening a stored case', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const first = await requestDecision(repo, record, null, true);
    const legacy = { ...first, kind: 'stop' as const, stopRuleIds: ['missing_rule'], warranty: { ...first.warranty, quote: 'Old clause', pdfPage: 1 } };
    await repo.put('cases', { ...record, decision: legacy });
    const reopened = await requestDecision(repo, record, null, true);
    expect(first.docAnswer.citations).not.toHaveLength(0);
    expect(reopened.docAnswer.citations).toEqual([]);
    expect(reopened.warranty).toMatchObject({ quote: null, pdfPage: null });
  });

  it('does not attach a decision to a different shared version', async () => {
    const record = (await repo.get('cases', CASE_ID))!;
    const stale = { ...record, payload: { ...record.payload, version: 'older-version' } };
    await expect(requestDecision(repo, stale, null, true)).rejects.toThrow(/different version/);
    expect((await repo.get('cases', CASE_ID))?.decision).toBeNull();
  });
});
