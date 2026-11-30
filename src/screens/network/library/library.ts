import { packEvidence } from '../../../ai/decision/evidence';
import { loadPageTexts } from '../../../ai/ask-manual/answer';
import { cataloguePageExists } from '../../../ai/decision/catalogue';
import { strings as s } from './strings';
import { writable } from 'svelte/store';
import type { AppContext } from '../../../app/context.svelte';
import { buildAuditEvent } from '../../../data/audit/events';
import type { Unsubscribe } from '../../../data/repository';
import {
  assertTransition, type DevicePack, type DocLibraryEntry, type FieldAction, type FieldActionStatus, type Permission,
  type QualificationKind,
} from '../../../domain';
import { checkActionSource, verifyDoc } from '../../../domain/docs/library';

type Scope = Pick<AppContext, 'repo' | 'session'>;

export interface LibraryView {
  ready: boolean;
  docs: DocLibraryEntry[];
  actions: FieldAction[];
  packs: DevicePack[];
  /** Display names of document proposers, by id; ids without a technician record are absent. */
  proposers: Map<string, string>;
}

const qualificationLabels = (): Record<QualificationKind, string> => ({ gas: s.gas, f_gas: 'F-gas Cat. I', electrical: 'SEP E', energy: s.energy });

export const fileName = (url: string) => url.split(/[?#]/)[0].split('/').pop() || url;
export const actionCode = (a: FieldAction) => a.displayCode || a.id;
export const qualifications = (a: FieldAction) => a.requiredQualifications.map((q) => qualificationLabels()[q]).join(', ');
export const packModels = (a: FieldAction, packs: readonly DevicePack[]) =>
  packs.find((p) => p.id === a.packId)?.models.join(', ') ?? a.filterBy.manufacturer;

/**
 * Why the draft cannot be released to the field catalogue, or null when it can: it must be a draft,
 * quote the manual and cite a verified library document of a model in its pack.
 */
function metadataBlock(action: FieldAction, docs: readonly DocLibraryEntry[], packs: readonly DevicePack[], networkId: string): string | null {
  if (action.status !== 'ai_draft') return s.notDraft(actionCode(action), action.status === 'approved');
  if (!action.source.quote.trim()) return s.noQuote(actionCode(action));
  const pack = packs.find((p) => p.id === action.packId);
  if (!pack) return s.noPack(actionCode(action));
  const entry = docs.find(d => d.id === action.source.docId);
  if (!entry) return s.missingDoc;
  if (entry.source !== 'library' || entry.status !== 'verified') return s.unverified(entry.title);
  if (!cataloguePageExists(action, pack.docIds, entry)) return s.pageOutsidePack;
  for (const model of pack.models) {
    try {
      checkActionSource(action, docs, { networkId, manufacturer: pack.manufacturer, model });
      return null;
    } catch {
      // Another model of the pack may still be covered by the cited document.
    }
  }
  return s.outside(entry.title, pack.models.join(', '));
}

export async function approvalBlock(action: FieldAction, docs: readonly DocLibraryEntry[], packs: readonly DevicePack[], networkId: string) {
  const reason = metadataBlock(action, docs, packs, networkId);
  if (reason) return reason;
  const evidence = await packEvidence(docs.filter(doc => doc.id === action.source.docId), loadPageTexts);
  const [checked] = evidence.verifyAction(action);
  if (!checked || checked.thresholds?.length !== action.thresholds?.length) return s.noQuote(actionCode(action));
  return null;
}

/** The knowledge engineer's library: live documents, field actions and packs of the member's network. */
export function openLibrary(app: Scope) {
  const { repo, session } = app;
  const { networkId } = session.membership;
  const state = writable<LibraryView>({ ready: false, docs: [], actions: [], packs: [], proposers: new Map() });
  const loaded = new Set<string>();
  const set = (patch: Partial<LibraryView>, part: string) => {
    loaded.add(part);
    state.update((s) => ({ ...s, ...patch, ready: loaded.size === 3 }));
  };
  const off: Unsubscribe[] = [
    repo.subscribe('docLibrary', { networkId }, (docs) => {
      set({ docs: docs.filter((d) => d.status !== 'retired') }, 'docs');
      void names(docs);
    }),
    // Firestore shows drafts only to roles that draft or approve; an unfiltered query from any other role is refused.
    repo.subscribe('fieldActions', session.can('fieldaction.draft') || session.can('fieldaction.approve') ? {} : { status: 'approved' },
      (actions) => set({ actions }, 'actions')),
    repo.subscribe('devicePacks', {}, (packs) => set({ packs }, 'packs')),
  ];

  async function names(docs: DocLibraryEntry[]) {
    const ids = [...new Set(docs.filter((d) => d.status === 'proposed').map((d) => d.proposedBy.id))];
    const found = await Promise.all(ids.map((id) => repo.get('technicians', id).catch(() => null)));
    state.update((s) => ({ ...s, proposers: new Map(found.flatMap((t) => (t ? [[t.id, t.displayName] as const] : []))) }));
  }

  const permissions = () => session.role.permissions as readonly Permission[];
  const now = () => new Date().toISOString();

  /** Audit first: Firestore accepts a field action status change only once its `{id}__{status}` event exists. */
  async function move(action: FieldAction, to: Exclude<FieldActionStatus, 'ai_draft'>, change: Partial<FieldAction>) {
    assertTransition('fieldAction', action.status, to, permissions());
    const at = now();
    const { uid, roleIds, technicianId } = session.membership;
    const event = await buildAuditEvent({ networkId, actor: { uid, roleIds, technicianId }, at },
      `fieldaction.${to}`, { kind: 'fieldAction', id: action.id }, action.status, to);
    await repo.put('auditEvents', { ...event, id: `${action.id}__${to}` });
    await repo.put('fieldActions', { ...action, ...change, status: to });
  }

  return {
    subscribe: state.subscribe,
    async verify(doc: DocLibraryEntry) {
      await repo.put('docLibrary', verifyDoc(doc, session.uid, permissions(), now()));
    },
    async approve(action: FieldAction, view: LibraryView) {
      const reason = await approvalBlock(action, view.docs, view.packs, networkId);
      if (reason) throw new Error(reason);
      await move(action, 'approved', { approvedBy: { engineerId: session.uid, at: now() } });
    },
    async withdraw(action: FieldAction) {
      await move(action, 'withdrawn', {});
    },
    dispose() { off.forEach((f) => f()); },
  };
}

/**
 * Documents and field actions for one device pack and, optionally, one of its models (`?pack=&model=` from a case).
 * Without a pack the whole library is returned; an unknown pack returns nothing so the screen can say so.
 */
export function filterLibrary(view: LibraryView, packId: string | null, model: string | null) {
  if (!packId) return { pack: null, docs: view.docs, actions: view.actions };
  const pack = view.packs.find((p) => p.id === packId) ?? null;
  if (!pack || (model && !pack.models.includes(model))) return { pack, docs: [], actions: [] };
  const models = model ? [model] : pack.models;
  return {
    pack,
    docs: view.docs.filter((d) => (pack.docIds.includes(d.id) || d.manufacturer === pack.manufacturer) && (d.models.length ? d.models.some((m) => models.includes(m)) : pack.docIds.includes(d.id))),
    actions: view.actions.filter((a) => a.packId === pack.id),
  };
}
