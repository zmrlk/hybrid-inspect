import { s } from './strings';
import type { AppSession } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import type { SharedCase, ServiceDecision, StopRule, VisitOutcome } from '../../../domain';
import { requestDecisionReview, recordVisitOutcome } from './actions';
import { decisionHeadings, reviewAction } from './review';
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
  let stopRules = $state.raw<StopRule[]>([]);
  $effect(() => {
    const ids = decision.stopRuleIds;
    const packId = device.current?.packId;
    stopRules = [];
    if (!packId || !ids.length) return;
    return repository.subscribe('stopRules', { packId }, rules => {
      stopRules = rules.filter(rule => ids.includes(rule.id));
    });
  });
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

  const issue = $derived(reviewAction(decision, device.current, pack.current, action.current, tech.current, manual.current, day, s));
  const repair = $derived(decision.kind === 'fix_on_site' && decision.stopRuleIds.length === 0);
  const halted = $derived(decision.kind === 'stop' || decision.stopRuleIds.length > 0);
  const kind = $derived(decision.kind === 'fix_on_site' && !repair ? 'stop' : decision.kind);
  const loading = $derived(device.loading || tech.loading || pack.loading || action.loading || manual.loading);
  const inspectionTitle = $derived(repair && issue && !loading ? s.reviewBeforeRepair : decisionHeadings(s)[kind]);
  const safety = $derived([...new Set([...(action.current?.safety ?? []), ...decision.safetyFirst])]);
  let checked = $state<string[]>([]);
  let confirmed = $state(false);
  let completedSteps = $state(0);
  $effect(() => {
    // A changed safety condition requires a new acknowledgement, even for the same case.
    void [decision, action.current, device.current, pack.current, tech.current, manual.current, connected, day];
    checked = [];
    confirmed = false;
    completedSteps = 0;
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
  let feedback = $state<'outcomeSaved' | 'visitClosed' | 'saveFailed' | null>(null);
  async function saveOutcome(outcome: VisitOutcome) {
    if (!assignedVisit || assignedVisit.status !== 'on_site' || !session.can('case.capture') || saving) return false;
    saving = true;
    try {
      const saved = await recordVisitOutcome(repository, session, record, outcome);
      feedback = saved ? 'outcomeSaved' : 'visitClosed';
      return saved;
    } catch {
      feedback = 'saveFailed';
      return false;
    } finally { saving = false; }
  }
  const mayConfirm = $derived(repair && !loading && !issue && connected);
  function checkSafety(item: string, acknowledged: boolean) {
    if (!mayConfirm || !safety.includes(item)) return;
    checked = checked.filter(value => value !== item);
    if (acknowledged) checked.push(item);
    confirmed = safety.every(value => checked.includes(value));
    if (!confirmed) completedSteps = 0;
  }

  function checkStep(index: number, done: boolean) {
    if (!confirmed || !mayConfirm || index < 0 || index >= decision.steps.length) return;
    if (done && index === completedSteps) completedSteps += 1;
    if (!done && index < completedSteps) completedSteps = index;
  }

  return {
    get title() { return inspectionTitle; }, get reason() { return issue; }, get loading() { return loading; },
    get repair() { return repair; }, get halted() { return halted; }, get safety() { return repair ? safety : decision.safetyFirst; },
    get action() { return action.current; }, get manual() { return manual.current; }, get stopRules() { return stopRules; },
    get manufacturer() { return pack.current?.manufacturer ?? ''; },
    get mayConfirm() { return mayConfirm; }, get steps() { return confirmed && mayConfirm ? action.current?.steps ?? [] : []; },
    get checked() { return checked; }, checkSafety,
    confirm() { if (mayConfirm && !safety.length) confirmed = true; },
    get completedSteps() { return completedSteps; }, checkStep,
    askNetwork, get requestState() { return requestState; }, get canAsk() { return connected && session.can('message.send'); },
    get visit() { return assignedVisit; }, get canSave() { return assignedVisit?.status === 'on_site' && session.can('case.capture'); },
    saveOutcome, get saving() { return saving; }, get feedback() { return feedback ? s[feedback] : ''; },
  };
}
