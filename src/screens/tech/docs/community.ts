/** The part of the MOJE-573 community contract (`src/ai/community/index.ts`) this screen reads. */
export interface CommunityNote {
  post: { id: string; title: string; body: string; author: { handle: string }; postedAt: string; helpfulVotes: number };
  matched: { errorCodes: string[]; keywords: string[] };
  label: 'unverified';
}
export interface CommunityQuery { packId: string; model?: string | null; errorCodes?: readonly string[]; symptom?: string | null; limit?: number }
interface CommunityModule {
  loadCommunityPosts(url: string): Promise<{ posts: never[]; error: string | null }>;
  searchCommunity(posts: readonly never[], q: CommunityQuery): CommunityNote[];
}

// Optional until MOJE-573 lands: a missing module yields "unavailable", never a build error.
const modules = import.meta.glob<CommunityModule>('/src/ai/community/index.ts');

// ponytail: one community file for the demo network; per-pack files when a second pack gets posts.
export const COMMUNITY_URL = '/demo/washer/community.json';

export interface CommunityResult { notes: CommunityNote[]; error: string | null }

/** Unverified notes for the fault, or an empty list with the reason; never throws. */
export async function communityNotes(q: CommunityQuery, load = modules): Promise<CommunityResult> {
  const loader = Object.values(load)[0];
  if (!loader) return { notes: [], error: 'community module is not installed' };
  try {
    const mod = await loader();
    const { posts, error } = await mod.loadCommunityPosts(COMMUNITY_URL);
    const notes = mod.searchCommunity(posts, q).filter((n) => n.label === 'unverified');
    return { notes, error };
  } catch (e) {
    return { notes: [], error: (e as Error).message };
  }
}
