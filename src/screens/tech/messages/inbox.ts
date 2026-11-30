import { strings as s } from './strings';
import { readable, writable, type Writable } from 'svelte/store';
import { caseContactNames, manualDraft, openReply, REPLY_MAX_CHARS, ReplyRejectedError, sendReply } from '../../../ai/reply-draft/reply';
import type { Repository, Unsubscribe } from '../../../data/repository';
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

/**
 * First clause of a case summary for the list preview, at most `max` characters. A longer clause
 * ends at a word boundary before any number, so a reading or part number is never split from its unit.
 */
export function previewLine(text: string, max = 80): string {
  const clause = text.split(/;\s|\.\s/)[0].replace(/[.;]$/, '').trim();
  if (clause.length <= max) return clause;
  const words = clause.split(/\s+/);
  const kept: string[] = [];
  for (const word of words) {
    if ([...kept, word].join(' ').length > max - 1) break;
    kept.push(word);
  }
  while (kept.length > 1 && (/\d/.test(kept.at(-1)!) || /\d/.test(words[kept.length]))) kept.pop();
  return kept.join(' ') + '…';
}

/** Object URLs of masked case images by case ID; a case without a stored image has no entry. */
export function caseThumbnails(repo: Repository, caseIds: readonly string[]) {
  return readable<ReadonlyMap<string, string>>(new Map(), (set) => {
    const urls = new Map<string, string>();
    let active = true;
    for (const caseId of caseIds) {
      repo.getCaseImage(caseId).then((image) => {
        if (!active || !image) return;
        urls.set(caseId, URL.createObjectURL(new Blob([new Uint8Array(image.jpeg)], { type: 'image/jpeg' })));
        set(new Map(urls));
      }, () => { /* A case without a readable image keeps its row without a thumbnail. */ });
    }
    return () => {
      active = false;
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  });
}

/**
 * Short codes of approved catalog field actions and stop rules by ID; a record without a code is left out.
 * The `approved` filter is required: Firestore lets a technician list only approved field actions.
 */
export function catalogCodes(repo: Repository) {
  return readable<ReadonlyMap<string, string>>(new Map(), (set) => {
    let actions: [string, string][] = [];
    let rules: [string, string][] = [];
    const publish = () => set(new Map([...actions, ...rules].filter(([, code]) => code)));
    const stopActions = repo.subscribe('fieldActions', { status: 'approved' }, (docs) => {
      actions = docs.map((doc) => [doc.id, doc.displayCode ?? '']);
      publish();
    });
    const stopRules = repo.subscribe('stopRules', {}, (docs) => {
      rules = docs.map((doc) => [doc.id, doc.displayCode ?? '']);
      publish();
    });
    return () => {
      stopActions();
      stopRules();
    };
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
      state.set({ text, phase: 'error', get error() { return s.offlineError; } });
      return;
    }
    const at = draft.at ?? new Date().toISOString();
    persist({ text, id, at });
    sending = true;
    state.set({ text, phase: 'sending', error: '' });
    try {
      const shared = await repo.get('cases', caseId);
      const contactNames = await caseContactNames(repo, shared);
      await sendReply(openReply(manualDraft(caseId)), text, {
        contactNames, caseId, from, newId: () => id, now: () => at, save: (message) => repo.put('messages', message),
      });
      persist(null);
      state.set({ text: '', phase: 'sent', error: '' });
    } catch (error) {
      state.set({ text, phase: 'error', get error() {
        if (!(error instanceof ReplyRejectedError) || !error.issues.length) return s.sendError;
        return error.issues.map((issue) => {
          if (issue.code === 'empty') return s.emptyReply;
          if (issue.code === 'too_long') return s.replyLimit(REPLY_MAX_CHARS);
          return s.replyPrivacy((issue.kinds ?? []).map((kind) => s[kind]).join(s.conjunction));
        }).join(' ');
      } });
    } finally {
      sending = false;
    }
  }

  return { subscribe: state.subscribe, edit, send };
}

/** Case id to the time of the newest message the technician has opened on this device. */
type ReadMarks = Record<string, string>;
const readMarks = new Map<string, Writable<ReadMarks>>();

function marksFor(repo: Repository, uid: string) {
  const key = 'redactbay:read:' + JSON.stringify([repo.demoId, uid]);
  let marks = readMarks.get(key);
  if (!marks) {
    let initial: ReadMarks = {};
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        initial = Object.fromEntries(Object.entries(value).filter(([, at]) => typeof at === 'string'));
      }
    } catch { /* Without device storage the marks last for this tab only. */ }
    marks = writable(initial);
    marks.subscribe((value) => {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Same as above. */ }
    });
    readMarks.set(key, marks);
  }
  return marks;
}

const fromNetwork = (message: Message) => message.from.role.startsWith('net_');
/** Seeded demo replies are history, not news: the badge counts only replies sent in this sandbox. */
const unreadCandidate = (message: Message) => fromNetwork(message) && message.draftOrigin !== 'demo_fixture';

/** Opening a case marks its conversation as read on this device, up to the newest message shown. */
export function markCaseRead(repo: Repository, uid: string, caseId: string, messages: Message[]) {
  const newest = Math.max(...messages.map((message) => Date.parse(message.at)));
  if (!Number.isFinite(newest)) return;
  marksFor(repo, uid).update((marks) => (Date.parse(marks[caseId] ?? '') >= newest ? marks : { ...marks, [caseId]: new Date(newest).toISOString() }));
}

/**
 * Network messages in this technician's cases that were not opened on this device. The read state is
 * local to the device and never written to the repository.
 */
export function unreadMessageCount(repo: Repository, uid: string, technicianId: string | null) {
  return readable(0, (set) => {
    if (!technicianId) return set(0);
    const byCase = new Map<string, Message[]>();
    const stops = new Map<string, Unsubscribe>();
    let marks: ReadMarks = {};
    const recount = () => {
      let count = 0;
      for (const [caseId, messages] of byCase) {
        const seen = Date.parse(marks[caseId] ?? '') || -Infinity;
        count += messages.filter((message) => unreadCandidate(message) && Date.parse(message.at) > seen).length;
      }
      set(count);
    };
    const stopMarks = marksFor(repo, uid).subscribe((value) => {
      marks = value;
      recount();
    });
    const stopCases = repo.subscribe('cases', { technicianId }, (cases) => {
      const ids = new Set(cases.map((item) => item.id));
      for (const [caseId, stop] of stops) {
        if (ids.has(caseId)) continue;
        stop();
        stops.delete(caseId);
        byCase.delete(caseId);
      }
      for (const caseId of ids) {
        if (stops.has(caseId)) continue;
        stops.set(caseId, repo.subscribe('messages', { caseId }, (messages) => {
          byCase.set(caseId, messages);
          recount();
        }));
      }
      recount();
    });
    return () => {
      stopCases();
      stopMarks();
      for (const stop of stops.values()) stop();
    };
  });
}
