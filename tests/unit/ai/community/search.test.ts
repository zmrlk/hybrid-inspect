import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  COMMUNITY_LABEL, loadCommunityPosts, parseCommunityPosts, searchCommunity, type CommunityPost,
} from '../../../../src/ai/community';
import type { FieldAction, StopRule } from '../../../../src/domain';
import { evaluateStopRules } from '../../../../src/rules/stop';

const DIR = 'public/demo/washer';
const raw = JSON.parse(readFileSync(`${DIR}/community.json`, 'utf8')) as unknown;
const posts = parseCommunityPosts(raw);
const pack = JSON.parse(readFileSync(`${DIR}/pack.json`, 'utf8')) as { FieldAction: FieldAction[]; StopRule: StopRule[] };
const cases = JSON.parse(readFileSync(`${DIR}/cases.json`, 'utf8')) as {
  id: string; note: string; packId: string; packVersion: string; errorCodes: string[];
}[];
const base = { packId: 'pack_velq_wv', model: 'WV-7' };

describe('community posts file', () => {
  it('parses, every post unverified and authored by a role handle', () => {
    expect(posts.length).toBeGreaterThanOrEqual(6);
    for (const p of posts) {
      expect(p.verification).toBe('unverified');
      expect(p.author.handle).toMatch(/^tech_\d{3}$/);
    }
  });

  it('reject a post marked verified or missing fields', () => {
    const one = (raw as CommunityPost[])[0];
    expect(() => parseCommunityPosts([{ ...one, verification: 'verified' }])).toThrow(/verification/);
    expect(() => parseCommunityPosts([{ ...one, title: '' }])).toThrow(/title/);
    expect(() => parseCommunityPosts([{ ...one, author: { role: 'technician', handle: 'Jan K.' } }])).toThrow(/author/);
    expect(() => parseCommunityPosts([{ ...one, errorCodes: [], symptomKeywords: [] }])).toThrow(/code or a keyword/);
    expect(() => parseCommunityPosts({})).toThrow(/array/);
  });
});

describe('searchCommunity', () => {
  it('ranks posts with the error code first and reports what matched', () => {
    const hits = searchCommunity(posts, { ...base, errorCodes: ['E21'] });
    expect(hits.length).toBe(3);
    for (const h of hits) {
      expect(h.matched.errorCodes).toEqual(['E21']);
      expect(h.label).toBe(COMMUNITY_LABEL);
    }
    expect(hits.map((h) => h.post.helpfulVotes)).toEqual([14, 9, 6]);
  });

  it('finds posts by symptom text, and by a code written in the symptom', () => {
    const bySymptom = searchCommunity(posts, { ...base, symptom: 'Washing machine does not drain' });
    expect(bySymptom.map((h) => h.post.id)).toEqual(['cp_wv7_001', 'cp_wv7_002', 'cp_wv7_003']);
    expect(bySymptom[0].matched).toEqual({ errorCodes: [], keywords: ['does not drain'] });
    const codeInText = searchCommunity(posts, { ...base, symptom: 'Drum stopped, e43 on the display' });
    expect(codeInText.every((h) => h.matched.errorCodes.includes('E43'))).toBe(true);
  });

  it('normalises codes', () => {
    expect(searchCommunity(posts, { ...base, errorCodes: [' e21 '] })).toEqual(searchCommunity(posts, { ...base, errorCodes: ['E21'] }));
  });

  it('returns nothing for an empty query instead of the whole board', () => {
    expect(searchCommunity(posts, { ...base })).toEqual([]);
    expect(searchCommunity(posts, { ...base, errorCodes: ['  '], symptom: ' , ' })).toEqual([]);
  });

  it('keeps to the pack and model of the device', () => {
    expect(searchCommunity(posts, { packId: 'pack_aurel_aw', errorCodes: ['E21'] })).toEqual([]);
    expect(searchCommunity(posts, { ...base, model: 'WV-9', errorCodes: ['E21'] })).toEqual([]);
  });

  it('respects the limit, default 5, ties by votes then newest', () => {
    const many = searchCommunity(posts, { ...base, symptom: 'does not drain, does not spin, leaks, door lock' });
    expect(many).toHaveLength(5);
    expect(searchCommunity(posts, { ...base, symptom: 'does not drain', limit: 1 })).toHaveLength(1);
    const twin = { ...posts[0], id: 'cp_wv7_900', postedAt: '2026-11-20T08:00:00Z' };
    expect(searchCommunity([posts[0], twin], { ...base, errorCodes: ['E21'] }).map((h) => h.post.id)).toEqual(['cp_wv7_900', 'cp_wv7_001']);
  });

  it('stays bounded and ordered on worst data', () => {
    const big: CommunityPost[] = Array.from({ length: 400 }, (_, i) => ({
      ...posts[0], id: `cp_x_${i}`, body: 'x'.repeat(2000), helpfulVotes: 0,
      symptomKeywords: Array.from({ length: 40 }, (_, k) => `kw ${k}`), postedAt: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z`,
    }));
    expect(parseCommunityPosts(big)).toHaveLength(400);
    const hits = searchCommunity(big, { ...base, errorCodes: ['E21'], limit: 10 });
    expect(hits).toHaveLength(10);
    expect(hits[0].post.postedAt >= hits[9].post.postedAt).toBe(true);
  });

  it('never returns an action, steps or a citation', () => {
    const hits = searchCommunity(posts, { ...base, symptom: 'does not drain does not spin leaks door', limit: 50 });
    for (const h of hits) {
      expect(Object.keys(h).sort()).toEqual(['label', 'matched', 'post', 'score']);
      expect(Object.keys(h.post)).not.toEqual(expect.arrayContaining(['fieldActionId']));
      expect(JSON.stringify(h)).not.toMatch(/fieldActionId|"steps"|pdfPage|"quote"/);
    }
  });
});

describe('community knowledge and the decision', () => {
  it('leaves every case decision unchanged, even next to an unsafe post', () => {
    const unsafe = posts.find((p) => p.errorCodes.includes('E51'))!;
    for (const c of cases) {
      const input = { packId: c.packId, packVersion: c.packVersion, symptom: c.note, errorCodes: c.errorCodes, severity: null };
      const before = evaluateStopRules(input, null);
      const hits = searchCommunity(posts, { ...base, errorCodes: c.errorCodes, symptom: c.note });
      expect(hits.length, c.id).toBeGreaterThan(0);
      expect(evaluateStopRules(input, null)).toEqual(before);
    }
    const leak = cases.find((c) => c.id === 'wv-03')!;
    const verdict = evaluateStopRules({ packId: leak.packId, packVersion: leak.packVersion, symptom: `${leak.note} ${unsafe.body}`, errorCodes: leak.errorCodes, severity: null });
    expect(verdict.kind).toBe('stop');
  });

  it('is not imported by the decision, rules or domain code', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : [p];
    });
    for (const f of ['src/ai/decision', 'src/rules', 'src/domain'].flatMap(files)) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/ai\/community|community\.json/);
    }
  });

  it('keeps the catalog as the only source of steps', () => {
    const actionText = JSON.stringify(pack.FieldAction);
    for (const p of posts) expect(actionText).not.toContain(p.body);
  });
});

describe('loadCommunityPosts', () => {
  it('loads and validates the file', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(raw)));
    expect(await loadCommunityPosts('/demo/washer/community.json', fetchImpl)).toEqual({ posts, error: null });
  });

  it('returns no posts and the reason when offline, missing or malformed', async () => {
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect(await loadCommunityPosts('/x', offline)).toEqual({ posts: [], error: 'Failed to fetch' });
    expect(await loadCommunityPosts('/x', async () => new Response('', { status: 404 }))).toEqual({ posts: [], error: 'HTTP 404' });
    const bad = await loadCommunityPosts('/x', async () => new Response('[{"verification":"verified"}]'));
    expect(bad.posts).toEqual([]);
    expect(bad.error).toMatch(/verification/);
  });
});
