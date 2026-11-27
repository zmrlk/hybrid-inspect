import { readable, writable } from 'svelte/store';
import { manualDraft, openReply, ReplyRejectedError, sendReply } from '../../../ai/reply-draft/reply';
import type { Repository } from '../../../data/repository';
import type { Message, SharedCase } from '../../../domain';

/** Only the technician's approved cases can be selected as conversations. */
export function technicianCases(repo: Repository, technicianId: string | null) {
  return readable<SharedCase[] | null>(null, (set) => {
    if (!technicianId) return set([]);
    return repo.subscribe('cases', { technicianId }, (cases) => {
      set(cases.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id)));
    });
  });
}

/** The subscription and its first snapshot belong exclusively to the selected case. */
export function caseMessages(repo: Repository, caseId: string | undefined) {
  return readable<Message[] | null>(null, (set) => {
    if (!caseId) return;
    return repo.subscribe('messages', { caseId }, (messages) => {
      set(messages.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id)));
    });
  });
}

interface LocalDraft { text: string; id: string; at: string | null }
interface ComposerState {
  text: string;
  phase: 'draft' | 'sending' | 'sent' | 'error';
  error: string;
}

function readDraft(key: string): LocalDraft | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (typeof value?.text === 'string' && typeof value.id === 'string' && (value.at === null || typeof value.at === 'string')) return value;
  } catch { /* A tab with storage disabled still keeps its draft in memory. */ }
  return null;
}

const composers = new WeakMap<Repository, Map<string, ReturnType<typeof createComposer>>>();

/** Returning to a case while a write is pending observes the same send and the same local draft. */
export function caseComposer(repo: Repository, uid: string, caseId: string, from: Message['from']) {
  let byCase = composers.get(repo);
  if (!byCase) {
    byCase = new Map();
    composers.set(repo, byCase);
  }
  const key = 'redactbay:reply:' + JSON.stringify([repo.demoId, uid, from.role, from.id, caseId]);
  let composer = byCase.get(key);
  if (!composer) {
    composer = createComposer(repo, key, caseId, from);
    byCase.set(key, composer);
  }
  return composer;
}

function createComposer(repo: Repository, key: string, caseId: string, from: Message['from']) {
  let draft = readDraft(key);
  let sending = false;
  const state = writable<ComposerState>({ text: draft?.text ?? '', phase: 'draft', error: '' });

  function persist(next: LocalDraft | null) {
    draft = next;
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* The in-memory draft remains available when tab storage is full or denied. */ }
  }

  function edit(text: string) {
    if (sending || draft?.text === text) return;
    persist(text ? { text, id: crypto.randomUUID(), at: null } : null);
    state.set({ text, phase: 'draft', error: '' });
  }

  async function send() {
    if (sending || !draft) return;
    const { text, id } = draft;
    if (!navigator.onLine) {
      state.set({ text, phase: 'error', error: 'You are offline. Send your draft when the connection returns.' });
      return;
    }
    const at = draft.at ?? new Date().toISOString();
    persist({ text, id, at });
    sending = true;
    state.set({ text, phase: 'sending', error: '' });
    try {
      await sendReply(openReply(manualDraft(caseId)), text, {
        caseId, from, newId: () => id, now: () => at, save: (message) => repo.put('messages', message),
      });
      persist(null);
      state.set({ text: '', phase: 'sent', error: '' });
    } catch (error) {
      state.set({ text, phase: 'error', error: error instanceof ReplyRejectedError ? error.message : 'Send failed. Try sending your draft again.' });
    } finally {
      sending = false;
    }
  }

  return { subscribe: state.subscribe, edit, send };
}
