import type { AppSession } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import type { SharedCase, ServiceDecision, VisitOutcome } from '../../../domain';
import { requestDecisionReview, recordVisitOutcome } from './actions';
import { headings, reviewAction } from './review';
import { watchRecord } from './record.svelte';

export interface DecisionInput {
  repository: Repository;
  record: SharedCase;
  decision: ServiceDecision;
  connected: boolean;
  session: AppSession;
}

/** Live state and commands for one decision. Bindings never expose procedure steps before confirmation. */
export function useDecision(input: () => DecisionInput) {
  const repository = $derived(input().repository);
  const record = $derived(input().record);
  const decision = $derived(input().decision);
  const connected = $derived(input().connected);
  const session = $derived(input().session);
  const repo = () => repository;
  const device = watchRecord(repo, 'devices', () => record.deviceId);
  const tech = watchRecord(repo, 'technicians', () => record.technicianId);
  const pack = watchRecord(repo, 'devicePacks', () => device.current?.packId ?? null);
  const action = watchRecord(repo, 'fieldActions', () => decision.fieldActionId);
  const manual = watchRecord(repo, 'docLibrary', () => action.current?.source.docId ?? decision.docAnswer.citations[0]?.docId ?? null);
  const visit = watchRecord(repo, 'visits', () => record.visitId);
  let day = $state(new Date().toISOString().slice(0, 10));
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      day = now.toISOString().slice(0, 10);
      timer = setTimeout(refresh, now.setUTCHours(24, 0, 0, 0) - Date.now() + 1);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); };
  });

  const issue = $derived(reviewAction(decision, device.current, pack.current, action.current, tech.current, manual.current, day));
  const repair = $derived(decision.kind === 'fix_on_site' && decision.stopRuleIds.length === 0);
  const halted = $derived(decision.kind === 'stop' || decision.stopRuleIds.length > 0);
  const kind = $derived(decision.kind === 'fix_on_site' && !repair ? 'stop' : decision.kind);
  const loading = $derived(device.loading || tech.loading || pack.loading || action.loading || manual.loading);
  const inspectionTitle = $derived(repair && issue && !loading ? 'Review before repair' : headings[kind]);
  const safety = $derived([...new Set([...(action.current?.safety ?? []), ...decision.safetyFirst])]);
  let confirmed = $state(false);
  $effect(() => {
    // A changed safety condition requires a new acknowledgement, even for the same case.
    void [decision, action.current, device.current, pack.current, tech.current, manual.current, connected, day];
    confirmed = false;
  });
  let requestState = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  async function askNetwork() {
    if (!connected || requestState === 'sent' || requestState === 'sending' || !session.can('message.send')) return;
    requestState = 'sending';
    try {
      await requestDecisionReview(repository, session, record, decision);
      requestState = 'sent';
    } catch {
      requestState = 'error';
    }
  }

  const assignedVisit = $derived(visit.current?.technicianId === record.technicianId
    && visit.current.workOrderId === record.workOrderId ? visit.current : null);
  let saving = $state(false);
  let feedback = $state('');
  async function saveOutcome(outcome: VisitOutcome) {
    if (!assignedVisit || assignedVisit.status !== 'on_site' || !session.can('case.capture') || saving) return;
    saving = true;
    try {
      const saved = await recordVisitOutcome(repository, session, record, outcome);
      feedback = saved ? 'Visit outcome saved.' : 'This visit is no longer open.';
    } catch {
      feedback = 'The outcome could not be saved. Try again.';
    } finally { saving = false; }
  }
  const mayConfirm = $derived(repair && !loading && !issue && connected);
  return {
    get title() { return inspectionTitle; }, get reason() { return issue; }, get loading() { return loading; },
    get repair() { return repair; }, get halted() { return halted; }, get safety() { return repair ? safety : decision.safetyFirst; },
    get action() { return action.current; }, get manual() { return manual.current; },
    get mayConfirm() { return mayConfirm; }, get steps() { return confirmed && mayConfirm ? action.current?.steps ?? [] : []; },
    confirm() { if (mayConfirm) confirmed = true; },
    askNetwork, get requestState() { return requestState; }, get canAsk() { return connected && session.can('message.send'); },
    get visit() { return assignedVisit; }, get canSave() { return assignedVisit?.status === 'on_site' && session.can('case.capture'); },
    saveOutcome, get saving() { return saving; }, get feedback() { return feedback; },
  };
}
