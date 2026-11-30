import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { FieldAction } from '../../../../../src/domain';
import { communityNotes, type CommunityNote } from '../../../../../src/screens/tech/docs/community';
import { codesIn } from '../../../../../src/rules/cardStop';
import { faultChecks, hostedUrl, pageHref, symptomCodes } from '../../../../../src/screens/tech/docs/docs';

describe('codesIn', () => {
  it('finds rule codes as whole words in any case', () => {
    expect(codesIn('Unit stops with e-hp after 20 min', ['E-HP', 'E-LP'])).toEqual(['E-HP']);
    expect(codesIn('Display shows E21, water left', ['E21', 'E2'])).toEqual(['E21']);
    expect(codesIn('No code shown', ['E21'])).toEqual([]);
  });
});

describe('links', () => {
  it('opens a same-origin or web PDF at the cited page and never other schemes', () => {
    expect(pageHref('/demo/heat-pump/aw9-service-manual.pdf', 14)).toBe('/demo/heat-pump/aw9-service-manual.pdf#page=14');
    expect(pageHref('https://x.test/a.pdf#page=2', null)).toBe('https://x.test/a.pdf');
    expect(pageHref('javascript:alert(1)', 1)).toBeUndefined();
    expect(pageHref('//evil.test/a.pdf', 1)).toBeUndefined();
  });
  it('points the cloud at the hosted copy of a demo document', () => {
    expect(hostedUrl('/demo/a.pdf')).toBe('https://hybrid-inspect-2026.web.app/demo/a.pdf');
    expect(hostedUrl('https://x.test/a.pdf')).toBe('https://x.test/a.pdf');
  });
});

const note = (label: string): CommunityNote => ({
  post: { id: `cp_${label}`, title: 't', body: 'b', author: { handle: 'tech_001' }, postedAt: '2026-11-01T00:00:00Z', helpfulVotes: 1 },
  matched: { errorCodes: ['E21'], keywords: [] }, label: label as 'unverified',
});

describe('communityNotes', () => {
  const q = { packId: 'pack_velq_wv', errorCodes: ['E21'] };
  it('says unavailable when the MOJE-573 module is missing', async () => {
    expect(await communityNotes(q, {})).toEqual({ notes: [], error: 'community module is not installed' });
  });
  it('keeps only notes labelled unverified', async () => {
    const mod = { loadCommunityPosts: async () => ({ posts: [], error: null }), searchCommunity: () => [note('unverified'), note('verified')] };
    const { notes } = await communityNotes(q, { x: async () => mod as never });
    expect(notes.map((n) => n.post.id)).toEqual(['cp_unverified']);
  });
  it('never throws when the module fails', async () => {
    const { notes, error } = await communityNotes(q, { x: async () => { throw new Error('offline'); } });
    expect(notes).toEqual([]);
    expect(error).toBe('offline');
  });
});

describe('fault checks', () => {
  const pack = JSON.parse(readFileSync('public/demo/heat-pump/pack.json', 'utf8'));
  const actions = pack.FieldAction as FieldAction[];
  it('reads display codes from the symptom', () => {
    expect(symptomCodes('E-HP stop after 20 min; fins blocked')).toEqual(['E-HP']);
    expect(symptomCodes('Display shows e21 and water left')).toEqual(['E21']);
    expect(symptomCodes('Noisy fan')).toEqual([]);
  });
  it('lists the thresholds of actions citing the code, with the manual page', () => {
    const checks = faultChecks(actions, ['E-HP'], null);
    expect(checks.map((c) => c.source.pdfPage)).toContain(14);
    expect(checks.every((c) => c.source.quote.length > 0)).toBe(true);
    expect(faultChecks(actions, [], null)).toEqual([]);
  });
});

describe('communityNotes with the MOJE-573 module and demo posts', () => {
  it('returns unverified washer notes for E21 and none for another pack', async () => {
    const json = readFileSync('public/demo/washer/community.json', 'utf8');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(json, { status: 200 })));
    try {
      const washer = await communityNotes({ packId: 'pack_velq_wv', model: 'WV-7', errorCodes: ['E21'], symptom: null });
      expect(washer.error).toBeNull();
      expect(washer.notes.length).toBeGreaterThan(0);
      expect(washer.notes.every((n) => n.label === 'unverified' && n.matched.errorCodes.includes('E21'))).toBe(true);
      const other = await communityNotes({ packId: 'pack_aurel_aw', model: 'AW-9', errorCodes: ['E-HP'], symptom: 'fins blocked' });
      expect(other.notes).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
