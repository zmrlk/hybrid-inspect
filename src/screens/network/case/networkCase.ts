import { readStoredView } from '../../tech/approve/decision';
import { strings as s } from './strings';
import { get, writable } from 'svelte/store';
import {
  cancelReply, caseContactNames, manualDraft, openReply, ReplyRejectedError, runReplyDraft, sendReply,
  type DraftOrigin, type ReplySession,
} from '../../../ai/reply-draft/reply';
import type { AppContext } from '../../../app/context.svelte';
import type { FirestoreRepository } from '../../../data/firestore/repository';
import type { Repository, Unsubscribe } from '../../../data/repository';
import type { CaseImage, Message, SharedCase } from '../../../domain';

type Scope = Pick<AppContext, 'repo' | 'activeCaseId' | 'session'>;

interface CaseView {
  status: 'loading' | 'available' | 'unavailable';
  shared: SharedCase | null;
  image: CaseImage | null;
  /** Display name of the case's technician; null until read or when unavailable. */
  technician: string | null;
  warrantyUntil: string | null;
  /** Catalogue action or stop rule behind the decision, by display code or in words. */
  procedure: string | null;
  messages: Message[];
  threadReady: boolean;
  reply: 'closed' | 'generating' | 'editing' | 'sending';
  text: string;
  origin: DraftOrigin;
  notice: string;
}

const empty = (status: CaseView['status']): CaseView => ({
  status, shared: null, image: null, technician: null, warrantyUntil: null, procedure: null, messages: [], threadReady: false,
  reply: 'closed', text: '', origin: 'manual', notice: '',
});

async function matchesApprovedImage(image: CaseImage, hash: string) {
  if (image.sha256 !== hash) return false;
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(image.jpeg));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') === hash;
}

/** One active case in one sandbox and role. Dispose on navigation to release listeners and invalidate pending drafts. */
export function openNetworkCase(app: Scope, generate = runReplyDraft) {
  const { activeCaseId: caseId, session } = app;
  const repo: Repository & Partial<Pick<FirestoreRepository, 'watchStatus'>> = app.repo;
  const { role, uid } = session;
  const state = writable<CaseView>(empty('loading'));
  let active = true;
  let generation = 0;
  let unsubscribeCase: Unsubscribe | undefined;
  let unsubscribeThread: Unsubscribe | undefined;
  let unsubscribeAccess: Unsubscribe | undefined;
  let draft: ReplySession | null = null;
  let replyId = '';
  let firstSendAt: string | null = null;
  let imageHash: string | null = null;
  let people = false;

  const inScope = () => active && app.repo === repo && app.activeCaseId === caseId
    && session.uid === uid && session.role.id === role.id && session.can('case.read_network');
  const canReply = () => inScope() && session.can('message.send') && get(state).threadReady;
  const patch = (changes: Partial<CaseView>) => state.update(s => ({ ...s, ...changes }));

  function clearCase() {
    generation++;
    unsubscribeThread?.();
    unsubscribeThread = undefined;
    imageHash = null;
    people = false;
    draft = null;
    state.set(empty('unavailable'));
  }

  function dispose() {
    active = false;
    unsubscribeCase?.();
    unsubscribeAccess?.();
    clearCase();
  }

  function display(shared: SharedCase | null) {
    if (!inScope() || shared?.id !== caseId) return clearCase();
    patch({ status: 'available', shared });
    if (!unsubscribeThread) {
      unsubscribeThread = repo.subscribe('messages', { caseId }, rows => {
        if (!inScope()) return clearCase();
        const messages = rows.filter(m => m.caseId === caseId)
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
        patch({ messages, threadReady: true });
      });
    }

    if (!people) {
      people = true;
      void Promise.all([repo.get('technicians', shared.technicianId), repo.get('devices', shared.deviceId)])
        .then(([tech, device]) => {
          if (inScope() && people) patch({ technician: tech?.displayName ?? null, warrantyUntil: device?.warrantyUntil ?? null });
        }).catch(() => { /* Name and warranty date are optional context for the approved card. */ });
      const actionId = shared.decision?.fieldActionId;
      const ruleId = shared.decision?.stopRuleIds[0];
      const rule = actionId ? repo.get('fieldActions', actionId).then(a => a && (a.displayCode ? `Procedure ${a.displayCode}` : a.title))
        : ruleId ? repo.get('stopRules', ruleId).then(r => r && (r.displayCode ? s.ruleCode(r.displayCode) : r.title))
          : Promise.resolve(null);
      void rule.then(procedure => { if (inScope() && people) patch({ procedure }); })
        .catch(() => { /* Unapproved actions are not readable; the decision summary still names the step. */ });
    }

    const hash = shared.payload.imageStored ? shared.payload.imageSha256 : null;
    if (hash === imageHash) return;
    imageHash = hash;
    patch({ image: null });
    if (hash) void repo.getCaseImage(caseId).then(async image => {
      if (image && await matchesApprovedImage(image, hash) && inScope() && hash === imageHash) patch({ image });
    }).catch(() => { /* The approved card is still readable without its attachment. */ });
  }

  async function load() {
    try {
      if (!inScope()) return clearCase();
      unsubscribeAccess = repo.watchStatus?.(s => { if (s.released || s.error) dispose(); });
      if (!active) {
        unsubscribeAccess?.();
        return;
      }
      // A denied initial read rejects; the repository's subscription has no error callback.
      const shared = await repo.get('cases', caseId);
      if (!inScope()) return;
      display(shared);
      unsubscribeCase = repo.subscribeDoc('cases', caseId, display);
    } catch {
      dispose();
    }
  }

  function cancel() {
    if (get(state).reply === 'sending') return;
    generation++;
    if (draft) cancelReply(draft);
    draft = null;
    patch({ reply: 'closed', text: '', notice: '', origin: 'manual' });
  }

  async function start(suggest = false) {
    const { shared, messages, reply } = get(state);
    if (!shared || !canReply() || reply !== 'closed') return;
    const request = ++generation;
    patch({ reply: 'generating', notice: '' });
    let result = manualDraft(caseId);
    if (suggest) {
      try {
        const contactNames = await caseContactNames(repo, shared);
        const decision = shared.decision && (await readStoredView(repo, shared, shared.decision)).decision;
        result = await generate({ sharedCase: { ...shared, decision }, messages, contactNames });
      } catch {
        result = manualDraft(caseId, 'The case contacts could not be checked.');
      }
    }
    if (request !== generation || !canReply()) return;
    draft = openReply(result);
    replyId = crypto.randomUUID();
    firstSendAt = null;
    patch({ reply: 'editing', text: result.text, origin: result.draftOrigin,
      notice: result.failure ? s.draftUnavailable : '' });
  }

  async function approve() {
    if (!canReply() || !draft || get(state).reply !== 'editing') return;
    const current = draft;
    const { text } = get(state);
    patch({ reply: 'sending', notice: '' });
    try {
      const shared = await repo.get('cases', caseId);
      const contactNames = await caseContactNames(repo, shared);
      await sendReply(current, text, {
        contactNames, caseId, from: { role: role.id, id: uid }, newId: () => replyId,
        now: () => firstSendAt ??= new Date().toISOString(), save: m => repo.put('messages', m),
      });
      if (current !== draft || !inScope()) return;
      draft = null;
      patch({ reply: 'closed', text: '', notice: s.replySent, origin: 'manual' });
    } catch (error) {
      if (current === draft && inScope()) patch({ reply: 'editing',
        notice: error instanceof ReplyRejectedError ? error.message : s.sendFailed });
    }
  }

  void load();
  return {
    subscribe: state.subscribe, start, cancel, approve, dispose,
    edit(text: string) { if (canReply() && get(state).reply === 'editing') patch({ text, notice: '' }); },
  };
}
