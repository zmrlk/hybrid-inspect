/**
 * Community knowledge: posts written by technicians of the network, searched locally by error code and
 * symptom. Posts are never verified by the manufacturer, so every post and hit carries the `unverified`
 * label and a hit holds no field action, steps or citation. Decisions come only from the approved
 * catalog, manual quotes and stop rules; nothing in this module feeds them.
 */

export const COMMUNITY_LABEL = 'unverified' as const;
export const DEFAULT_LIMIT = 5;

export interface CommunityPost {
  id: string;
  packId: string;
  models: string[];
  /** Display codes, upper case. */
  errorCodes: string[];
  symptomKeywords: string[];
  title: string;
  body: string;
  /** A role handle only; never a name. */
  author: { role: 'technician'; handle: string };
  /** ISO 8601, UTC. */
  postedAt: string;
  helpfulVotes: number;
  verification: typeof COMMUNITY_LABEL;
}

export interface CommunityQuery {
  packId: string;
  model?: string | null;
  errorCodes?: readonly string[];
  symptom?: string | null;
  /** Default {@link DEFAULT_LIMIT}. */
  limit?: number;
}

export interface CommunityHit {
  post: CommunityPost;
  score: number;
  matched: { errorCodes: string[]; keywords: string[] };
  label: typeof COMMUNITY_LABEL;
}

const HANDLE = /^tech_\d{3}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const code = (c: string) => c.trim().toUpperCase();
const words = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

function fail(path: string, why: string): never {
  throw new Error(`community post ${path}: ${why}`);
}

function strings(v: unknown, path: string): string[] {
  if (!Array.isArray(v) || v.some((s) => typeof s !== 'string' || s.trim() === '')) fail(path, 'expected non-empty strings');
  return v as string[];
}

function text(v: unknown, path: string): string {
  if (typeof v !== 'string' || v.trim() === '') fail(path, 'expected text');
  return v;
}

/** Validates the community file. Throws on the first malformed post or any post not marked `unverified`. */
export function parseCommunityPosts(raw: unknown): CommunityPost[] {
  if (!Array.isArray(raw)) fail('$', 'expected array');
  return raw.map((p, i) => {
    const at = `$[${i}]`;
    if (typeof p !== 'object' || p === null) fail(at, 'expected object');
    const r = p as Record<string, unknown>;
    if (r.verification !== COMMUNITY_LABEL) fail(`${at}.verification`, `must be "${COMMUNITY_LABEL}"`);
    const author = r.author as Record<string, unknown> | null;
    if (author?.role !== 'technician' || typeof author.handle !== 'string' || !HANDLE.test(author.handle)) {
      fail(`${at}.author`, 'expected a technician role handle tech_NNN');
    }
    if (typeof r.postedAt !== 'string' || !ISO_UTC.test(r.postedAt)) fail(`${at}.postedAt`, 'expected ISO 8601 UTC');
    if (!Number.isInteger(r.helpfulVotes) || (r.helpfulVotes as number) < 0) fail(`${at}.helpfulVotes`, 'expected integer >= 0');
    const errorCodes = strings(r.errorCodes, `${at}.errorCodes`).map(code);
    const symptomKeywords = strings(r.symptomKeywords, `${at}.symptomKeywords`);
    if (errorCodes.length + symptomKeywords.length === 0) fail(at, 'needs an error code or a keyword to be found');
    return {
      id: text(r.id, `${at}.id`), packId: text(r.packId, `${at}.packId`),
      models: strings(r.models, `${at}.models`), errorCodes, symptomKeywords,
      title: text(r.title, `${at}.title`), body: text(r.body, `${at}.body`),
      author: { role: 'technician', handle: author!.handle as string },
      postedAt: r.postedAt, helpfulVotes: r.helpfulVotes as number, verification: COMMUNITY_LABEL,
    };
  });
}

/**
 * Posts of the query's pack (and model, when given) matched by error code or symptom keyword.
 * A code given in `errorCodes` or written in the symptom counts as a code match, which outweighs any number of keyword matches. Ties: more votes, then newer. An empty
 * query returns no hits rather than the whole board.
 */
export function searchCommunity(posts: readonly CommunityPost[], q: CommunityQuery): CommunityHit[] {
  const codes = new Set((q.errorCodes ?? []).map(code).filter(Boolean));
  const symptom = words(q.symptom ?? '');
  if (codes.size === 0 && symptom.trim() === '') return [];
  const model = q.model?.trim();
  const limit = Math.max(0, Math.floor(q.limit ?? DEFAULT_LIMIT));

  return posts
    .filter((p) => p.packId === q.packId && (!model || p.models.includes(model)))
    .map((post): CommunityHit => {
      const matchedCodes = post.errorCodes.filter((c) => codes.has(c) || symptom.includes(words(c)));
      const keywords = post.symptomKeywords.filter((k) => symptom.includes(words(k)));
      return {
        post, score: matchedCodes.length * 100 + keywords.length,
        matched: { errorCodes: matchedCodes, keywords }, label: COMMUNITY_LABEL,
      };
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || b.post.helpfulVotes - a.post.helpfulVotes || b.post.postedAt.localeCompare(a.post.postedAt))
    .slice(0, limit);
}

/** Loads and validates the pack's community file. Never throws: offline or a bad file gives no posts and the reason. */
export async function loadCommunityPosts(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ posts: CommunityPost[]; error: string | null }> {
  try {
    const res = await fetchImpl(url);
    if (!res.ok) return { posts: [], error: `HTTP ${res.status}` };
    return { posts: parseCommunityPosts(await res.json()), error: null };
  } catch (e) {
    return { posts: [], error: e instanceof Error ? e.message : String(e) };
  }
}
