/**
 * The one place screens get the session, the data repository, the case being worked on and the local drafts.
 * Screens call `useApp()` and never create a repository, a draft store or a role state of their own.
 */
import { DEFAULT_ROLES, type Membership, type Permission, type Role, type RoleId, type Side } from '../domain';
import { can as roleCan } from '../domain/access/can';
import { expandAccess } from '../domain/access/roles';
import { createMemoryRepository } from '../data/memory/memoryRepository';
import { DEMO_SEED } from '../data/memory/seed';
import type { DemoSeed, Repository } from '../data/repository';
import { exportCount, exportScope } from '../lib/drafts/exportCount.svelte';
import { openDraftStore, type DraftStore } from '../lib/drafts/activeCaseDraft';

/** What a signed-in member brings when the app switches from the local sandbox to a Firestore sandbox. */
export interface Sandbox {
  uid: string;
  demoId: string;
  ownerUid: string;
  membership: Membership;
  repo: Repository;
}

export interface AppSession {
  readonly uid: string;
  readonly demoId: string;
  readonly ownerUid: string;
  readonly membership: Membership;
  readonly sides: readonly Side[];
  /** The role the member is acting in now; always one of `membership.roleIds`. */
  readonly role: Role;
  /** Roles the member may switch to, in the order of the permission matrix. */
  readonly roles: readonly Role[];
  /** Throws for a role the membership does not hold. */
  setRole(roleId: RoleId): void;
  /** A screen or menu item without a permission is open to every role; anything else must be granted to the active role. */
  can(permission: Permission | undefined): boolean;
}

export interface AppContext {
  readonly session: AppSession;
  readonly repo: Repository;
  /** From `?case=<id>` before the `#`, so hash navigation keeps it. */
  readonly activeCaseId: string;
  openCase(id: string): void;
  /** The technician the member acts as on the technician side; null for a network-only member. */
  readonly technicianId: string | null;
  /** Approved cases on this device waiting to be sent; null while unknown or when draft storage is unavailable. */
  readonly pendingCaseCount: number | null;
  /** ISO time of the last data the server confirmed for this device (see `Repository.lastConfirmedSync`); null before any. */
  readonly lastConfirmedSync: string | null;
  readonly drafts: DraftStore;
}

const LOCAL_UID = 'local_owner';
const CASE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Seeded AI results were never produced by a model in this session, so their source badge must say so. */
function asDemoFixtures(seed: DemoSeed): DemoSeed {
  const fixture = { origin: 'demo_fixture', ms: 0, bytesSent: 0 } as const;
  return {
    ...seed,
    cases: seed.cases?.map((c) => ({
      ...c, decision: c.decision && { ...c.decision, ...fixture, docAnswer: { ...c.decision.docAnswer, ...fixture } },
    })),
    fieldActions: seed.fieldActions?.map((a) => ({ ...a, draftedBy: { ...a.draftedBy, origin: 'demo_fixture' } })),
  };
}

/**
 * The offline sandbox the app starts in. Its owner holds every role so the whole permission matrix can be
 * walked on one device; a Firestore sandbox grants only the roles stored on the member's membership.
 */
export function localSandbox(): Sandbox {
  const access = expandAccess(DEFAULT_ROLES.map((r) => r.id));
  const membership: Membership = {
    uid: LOCAL_UID, ...access, technicianId: 'tech_01', companyId: 'co_tech_01', networkId: 'net_aurel',
    grantedBy: null, grantedAt: new Date(0).toISOString(), joinCode: null,
  };
  return { uid: LOCAL_UID, demoId: 'local', ownerUid: LOCAL_UID, membership, repo: createMemoryRepository('local', asDemoFixtures(DEMO_SEED)) };
}

function rolesOf(membership: Membership): Role[] {
  return DEFAULT_ROLES.filter((r) => membership.roleIds.includes(r.id));
}

/** Reads `?case=`; without a valid one, writes a fresh id into the address without adding a history entry. */
function caseFromAddress(): string {
  const id = new URLSearchParams(location.search).get('case');
  if (id && CASE_ID.test(id)) return id;
  const fresh = crypto.randomUUID();
  writeCase(fresh);
  return fresh;
}

function writeCase(id: string) {
  const url = new URL(location.href);
  url.searchParams.set('case', id);
  history.replaceState(history.state, '', url);
}

/** Opens the store on first use, so screens can call it before IndexedDB answers. */
function lazyDrafts(open: Promise<DraftStore>): DraftStore {
  const use = <T>(fn: (s: DraftStore) => Promise<T>) => open.then(fn);
  return {
    load: (id) => use((s) => s.load(id)),
    save: (draft) => use((s) => s.save(draft)),
    approve: (id, receipt) => use((s) => s.approve(id, receipt)),
    withdraw: (id, approvalId) => use((s) => s.withdraw(id, approvalId)),
    isApproved: (id, approvalId) => use((s) => s.isApproved(id, approvalId)),
    remove: (id) => use((s) => s.remove(id)),
    removeIfUnchanged: (draft) => use((s) => s.removeIfUnchanged(draft)),
    countApproved: () => use((s) => s.countApproved()),
    subscribe(onChange) {
      let off: (() => void) | null = null;
      let stopped = false;
      open.then((s) => { if (!stopped) off = s.subscribe(onChange); }, () => undefined);
      return () => { stopped = true; off?.(); };
    },
    close: () => void open.then((s) => s.close(), () => undefined),
  };
}

/** Builds a context; the app uses the single instance from `useApp()`, tests build their own. */
export function createAppContext(start: Sandbox, openStore: () => Promise<DraftStore> = () => openDraftStore()): AppContext & {
  /** Switches to another sandbox (e.g. after joining a Firestore demo); the role resets to the first one held. */
  connect(sandbox: Sandbox): void;
} {
  let sandbox = $state.raw(start);
  let roleId = $state<RoleId>(start.membership.roleIds[0]);
  let caseId = $state(caseFromAddress());
  let pending = $state<number | null>(null);
  let synced = $state<string | null>(null);
  let stopSync = start.repo.lastConfirmedSync((at) => { synced = at; });

  // Plain functions, not $derived: the context is often created inside the first screen that calls useApp(),
  // and a derived owned by that screen goes stale once the screen unmounts.
  const roles = () => rolesOf(sandbox.membership);
  const role = () => roles().find((r) => r.id === roleId) ?? roles()[0];

  const opened = openStore();
  opened.catch(() => undefined);
  const drafts = lazyDrafts(opened);
  const refresh = () => drafts.countApproved().then((n) => { pending = n; }, () => { pending = null; });
  drafts.subscribe(refresh);
  void refresh();

  const session: AppSession = {
    get uid() { return sandbox.uid; },
    get demoId() { return sandbox.demoId; },
    get ownerUid() { return sandbox.ownerUid; },
    get membership() { return sandbox.membership; },
    get sides() { return sandbox.membership.sides; },
    get role() { return role(); },
    get roles() { return roles(); },
    setRole(id) {
      if (!sandbox.membership.roleIds.includes(id)) throw new Error(`Role ${id} is not granted to this member.`);
      roleId = id;
    },
    can(permission) {
      if (!permission) return true;
      return sandbox.membership.permissions.includes(permission) && roleCan({ roleIds: [role().id] }, permission);
    },
  };

  return {
    session,
    get repo() { return sandbox.repo; },
    get activeCaseId() { return caseId; },
    openCase(id) {
      if (!CASE_ID.test(id)) throw new Error('Invalid case id.');
      writeCase(id);
      caseId = id;
    },
    get technicianId() { return sandbox.membership.technicianId; },
    get pendingCaseCount() {
      const scope = exportScope(sandbox.demoId, sandbox.uid, sandbox.membership.technicianId);
      return pending === null ? null : pending + (exportCount.get(scope) ?? 0);
    },
    get lastConfirmedSync() { return synced; },
    drafts,
    connect(next) {
      sandbox = next;
      roleId = next.membership.roleIds[0];
      stopSync();
      stopSync = next.repo.lastConfirmedSync((at) => { synced = at; });
    },
  };
}

let app: ReturnType<typeof createAppContext> | null = null;

export function initializeAppContext(sandbox: Sandbox) {
  if (app) app.connect(sandbox);
  else app = createAppContext(sandbox);
  return app;
}

export function useApp() {
  app ??= createAppContext(localSandbox());
  return app;
}
