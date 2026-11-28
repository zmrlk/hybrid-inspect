/**
 * Test-only view for the two-roles integration check: one tab per role on one sandbox.
 * Query: `?demo=<sandbox id>&role=<role id>`. Uses the in-memory adapter; the scenario in
 * `two-roles.spec.ts` only drives the buttons and outputs, so it can run unchanged on another adapter.
 */
import { DEFAULT_ROLES, permissionsFor, type Message, type RoleId, type SharedCase } from '../../../../src/domain';
import { createMemoryRepository } from '../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../src/data/memory/seed';
import type { Unsubscribe } from '../../../../src/data/repository';

/** Seed cases are not part of the check; only cases created here are shown. */
const PROBE_CASE = /^case_probe_/;
const TECHNICIAN_ID = 'tech_01';

const params = new URLSearchParams(location.search);
const demoId = params.get('demo') ?? 'probe';
const role = DEFAULT_ROLES.find((r) => r.id === params.get('role'));
if (!role) throw new Error(`Unknown role ${params.get('role')}`);
const permissions = permissionsFor([role.id as RoleId]);
const may = (p: (typeof permissions)[number]) => permissions.includes(p);

const repo = createMemoryRepository(demoId, DEMO_SEED);
const el = (id: string) => document.getElementById(id)!;
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

el('role').textContent = role.label;
el('demo').textContent = demoId;

let current: SharedCase | null = null;
let stopMessages: Unsubscribe | null = null;

function showMessages(messages: Message[]) {
  const replies = messages.filter((m) => m.kind === 'text');
  el('replies').replaceChildren(...replies.map((m) => Object.assign(document.createElement('li'), { textContent: m.text })));
  el('status').textContent = messages.filter((m) => m.kind === 'status').at(-1)?.text ?? 'Waiting for network';
}

function showCase(cases: SharedCase[]) {
  const latest = cases.filter((c) => PROBE_CASE.test(c.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1) ?? null;
  if (latest?.id === current?.id) return;
  current = latest;
  stopMessages?.();
  stopMessages = null;
  el('case-id').textContent = latest?.id ?? '';
  showMessages([]);
  if (latest) stopMessages = repo.subscribe('messages', { caseId: latest.id }, (m) => showMessages(m.sort((a, b) => a.at.localeCompare(b.at))));
}

if (may('case.read_network')) repo.subscribe('cases', {}, showCase);
else if (may('case.read_own')) repo.subscribe('cases', { technicianId: TECHNICIAN_ID }, showCase);

if (may('case.capture')) {
  const button = el('create') as HTMLButtonElement;
  button.hidden = false;
  button.addEventListener('click', () => {
    const template = DEMO_SEED.cases![0];
    void repo.put('cases', {
      ...structuredClone(template),
      id: `case_probe_${crypto.randomUUID().slice(0, 8)}`, technicianId: TECHNICIAN_ID, decision: null, createdAt: now(),
    });
  });
}

if (may('case.read_network') && may('message.send')) {
  const button = el('reply') as HTMLButtonElement;
  button.hidden = false;
  button.addEventListener('click', () => {
    if (!current) return;
    const from = { role: role.id, id: `${role.id}_01` } as Message['from'];
    const base = { caseId: current.id, from, draftOrigin: 'manual' as const, at: now() };
    // Fixed ids per case: answering twice replaces the reply instead of adding another.
    void repo.put('messages', { ...base, id: `${current.id}_reply`, kind: 'text', text: 'Clean the heat exchanger first; the manual covers it.' });
    void repo.put('messages', { ...base, id: `${current.id}_status`, kind: 'status', text: 'Answered by network' });
  });
}
