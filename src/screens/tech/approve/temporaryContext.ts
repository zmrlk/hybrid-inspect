import { createMemoryRepository } from '../../../data/memory/memoryRepository';
import { DEMO_SEED } from '../../../data/memory/seed';
import type { CaseApproval } from '../../../data/firestore/repository';
import { openDraftStore } from '../../../lib/drafts/activeCaseDraft';
import { draftRevision } from './preview';
import type { ActiveCaseDraft } from '../../../domain';
import { can } from '../../../app/session.svelte';
const repo = createMemoryRepository('local', DEMO_SEED);
const member = { ...DEMO_SEED.memberships!.find(m => m.technicianId)!, uid: 'local_owner' };
const images = new Map<string, CaseApproval['image']>();
const adapter = Object.assign(repo, {
  async approveCase({ sharedCase, audit, image }: CaseApproval) {
    if (await repo.get('cases', sharedCase.id)) return false;
    await repo.put('cases', sharedCase);
    await repo.put('auditEvents', audit);
    images.set(sharedCase.id, image);
    return true;
  },
  getCaseImage: async (id: string) => images.get(id) ?? null,
});
let db: ReturnType<typeof openDraftStore>;
const drafts = () => db ??= openDraftStore();
export const useApp = () => ({
  activeCaseId: new URLSearchParams(location.search).get('case') ?? '',
  drafts: { async removeIfUnchanged(draft: ActiveCaseDraft) { const store = await drafts(); const fresh = await store.load(draft.id); if (!fresh || await draftRevision(fresh) !== await draftRevision(draft)) return false; await store.remove(draft.id); return true; }, load: async (id: string) => (await drafts()).load(id), save: async (draft: import('../../../domain').ActiveCaseDraft) => (await drafts()).save(draft) },
  repo: adapter, technicianId: member.technicianId,
  session: { uid: member.uid, membership: member, can, demoId: 'local' },
});
