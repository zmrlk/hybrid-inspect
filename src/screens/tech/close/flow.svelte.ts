import type { AppContext, AppSession } from '../../../app/context.svelte';
import type { DocOf, Repository } from '../../../data/repository';
import type { SharedCase, VisitOutcome } from '../../../domain';
import type { DraftStore } from '../../../lib/drafts/activeCaseDraft';
import { completeVisit, saveDraftEvidence, sendClaim } from './save';
import { assessedDraft, draftClaim, loadVisit, localReport, missingEvidence, type FailedPart, type VisitData } from './visit';

/** Reload when the active case or its visit changes in another tab, or the technician retries. */
export function createVisitLoader(app: AppContext) {
  let revision = $state(0);
  const onChange = () => {
    let previous: string | undefined;
    return (doc: unknown) => {
      const version = JSON.stringify(doc);
      if (previous !== undefined && version !== previous) revision++;
      previous = version;
    };
  };
  // A second local tab may receive the case or the outcome saved on the decision screen after its first read;
  // the network decides the claim, which changes only the claim document.
  $effect(() => {
    const follow = <C extends 'visits' | 'workOrders' | 'claims'>(collection: C) => {
      let id: string | undefined;
      let stop: (() => void) | undefined;
      return {
        to(next: string | null | undefined, onDoc: (doc: DocOf<C> | null) => void = onChange()) {
          if ((next ?? undefined) === id) return;
          stop?.();
          id = next ?? undefined;
          stop = id ? app.repo.subscribeDoc(collection, id, onDoc) : undefined;
        },
        stop: () => stop?.(),
      };
    };
    const visit = follow('visits');
    const order = follow('workOrders');
    const claim = follow('claims');
    let caseClaimId: string | null = null;
    const caseChanged = onChange();
    const orderChanged = onChange();
    const stopCase = app.repo.subscribeDoc('cases', app.activeCaseId, (record: SharedCase | null) => {
      caseChanged(record);
      caseClaimId = record?.claimId ?? null;
      visit.to(record?.visitId);
      order.to(record?.workOrderId, (doc) => {
        orderChanged(doc);
        claim.to(caseClaimId ?? doc?.claimId);
      });
      if (caseClaimId) claim.to(caseClaimId);
    });
    return () => { stopCase(); visit.stop(); order.stop(); claim.stop(); };
  });
  const result = $derived.by(() => {
    void revision;
    return loadVisit(app.repo, app.activeCaseId, app.technicianId, app.session.membership.networkId);
  });
  return { get result() { return result; }, retry() { revision++; } };
}

function removedPart(data: VisitData): FailedPart {
  return data.claim?.failedPartKept?.keptAt ??
    (data.claim?.evidence.failed_part_kept.note === 'Failed part discarded.' ? 'discarded' : 'unrecorded');
}

/** One of each van part the decision called for; the technician can untap it. */
function suggestedParts(data: VisitData): Record<string, number> {
  const needed = new Set(data.shared.decision?.partsAvailability.map((p) => p.partNumber));
  return Object.fromEntries(data.van.filter((s) => s.qty > 0 && needed.has(s.partNumber)).map((s) => [s.id, 1]));
}

/** Keeps visit entry, report preview and claim consent independent of the rendering component. */
export function createVisitFlow(data: VisitData, repo: Repository, session: AppSession, drafts: DraftStore) {
  let current = $state.raw(data);
  const form = $state({
    outcome: data.visit.outcome as VisitOutcome | null,
    quantities: data.visit.outcome === 'fixed' ? suggestedParts(data) : {},
    withClaim: !!data.claim || data.shared.decision?.kind === 'file_warranty_claim',
    disposition: removedPart(data), partNumber: data.claim?.failedPartKept?.partNumber ?? '',
    editingEvidence: false, consent: false,
  });
  let busy = $state(false);
  let error = $state('');
  const completed = $derived(current.visit.status === 'completed');
  const editable = $derived(current.visit.status === 'on_site' && current.order.status === 'in_progress' && session.can('case.capture'));
  const lines = $derived(current.van.filter((s) => form.quantities[s.id] > 0)
    .map((s) => ({ partNumber: s.partNumber, qty: form.quantities[s.id], from: 'van' as const })));
  const showDisposition = $derived((editable && form.withClaim && !current.claim) || form.editingEvidence);
  const claim = $derived(showDisposition ?
    draftClaim(current, form.disposition, form.partNumber, session.role.id) : current.claim);
  const gaps = $derived(claim ? missingEvidence(current, claim) : []);
  const canSend = $derived(completed && current.claim?.status === 'draft' && session.can('claim.submit'));
  const canSubmit = $derived(canSend && !form.editingEvidence && (!gaps.length || form.consent));

  async function write(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await action();
      const next = await loadVisit(repo, current.shared.id, session.membership.technicianId, session.membership.networkId);
      if (!next) throw new Error('The visit is no longer available.');
      current = next;
      form.consent = false;
      form.editingEvidence = false;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Could not confirm the save. Try again.';
      form.consent = false;
    } finally { busy = false; }
  }

  function validatePart() {
    if (showDisposition && ['van', 'site', 'returned'].includes(form.disposition) && !form.partNumber.trim())
      throw new Error('Enter the number of the retained part.');
  }

  return {
    form,
    get data() { return current; }, get busy() { return busy; }, get error() { return error; },
    get completed() { return completed; }, get editable() { return editable; }, get claim() { return claim; },
    get gaps() { return gaps; }, get showDisposition() { return showDisposition; },
    get canSend() { return canSend; }, get canSubmit() { return canSubmit; },
    chooseOutcome(outcome: VisitOutcome | null) {
      if (!editable || busy) return;
      form.outcome = outcome;
      form.quantities = outcome === 'fixed' ? suggestedParts(current) : {};
    },
    preview: () => localReport(current, completed ? current.visit : { outcome: form.outcome, partsUsed: lines }, drafts),
    save: () => write(async () => {
      if (!editable) throw new Error('This visit is not on site.');
      const outcome = form.outcome;
      if (!outcome) throw new Error('Choose the visit outcome before saving.');
      validatePart();
      const draft = form.withClaim && !current.claim && claim ? await assessedDraft(current, claim) : null;
      await completeVisit(repo, current, outcome, lines, draft);
    }),
    editEvidence() {
      if (!canSend || busy) return;
      form.disposition = removedPart(current);
      form.partNumber = current.claim?.failedPartKept?.partNumber ?? '';
      form.editingEvidence = true;
      form.consent = false;
    },
    saveEvidence: () => write(async () => {
      if (!canSend || !form.editingEvidence || !claim) throw new Error('This draft cannot be edited.');
      validatePart();
      await saveDraftEvidence(repo, current, session, await assessedDraft(current, claim));
    }),
    submit: () => write(async () => {
      if (!canSubmit) throw new Error('Review the claim and confirm any missing evidence before sending.');
      await sendClaim(repo, current, session, form.consent);
    }),
  };
}
