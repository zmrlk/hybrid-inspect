import { stopRuleIds, triageCase, triageFacts, type QueueTriage, type TriageModels } from '../../../ai/queue-triage/triage';
import type { SharedCase, WarrantyClaim } from '../../../domain';

export const filters = ['All cases', 'Urgent', 'Complete', 'Incomplete', 'Suggested unjustified'] as const;
export type QueueFilter = typeof filters[number];

function isIncomplete(c: SharedCase, claim: WarrantyClaim | undefined): boolean {
  const { card, device } = c.payload;
  if (!card.symptom?.trim() || !(card.equipment?.trim() || device.model?.trim())) return true;
  if (c.decision?.kind === 'collect_evidence' || c.decision?.missingEvidence.length
    || c.decision?.warranty.missingEvidence.length) return true;
  if (!claim) return c.claimId !== null;
  if (claim.status === 'needs_info') return true;
  if (claim.check) return !claim.check.complete || claim.check.missing.length > 0;
  return Object.values(claim.evidence).some(entry => !entry.present);
}

export function queueRow(c: SharedCase, claim: WarrantyClaim | undefined, triage: QueueTriage | undefined) {
  const stop = stopRuleIds(c).length > 0;
  const urgent = stop || triage?.urgency === 'urgent';
  const completeness = isIncomplete(c, claim) ? 'Incomplete' : 'Complete';
  const suggested = claim?.check?.suggestedStatus === 'unjustified';
  const categories: QueueFilter[] = ['All cases', completeness];
  if (urgent) categories.push('Urgent');
  if (suggested) categories.push('Suggested unjustified');
  return { c, triage, stop, urgent, completeness, suggested, categories };
}

const unavailable = async () => { throw new Error('Demo fixture: model unavailable'); };
const unavailableModels: TriageModels = {
  localStatus: async () => 'unavailable', preferred: unavailable, cloud: unavailable,
};

/** Schedule one model call at a time. A newer approved card invalidates even an in-flight answer. */
export function queueTriage(onChange: (answers: Map<string, QueueTriage>) => void) {
  const params = new URLSearchParams(location.search);
  const models = params.get('demo') === 'fixture' && params.get('model') === 'unavailable'
    ? unavailableModels : undefined;
  const answers = new Map<string, QueueTriage>();
  const revisions = new Map<string, string>();
  let pending: SharedCase[] = [];
  let running = false;
  let closed = false;
  let active: SharedCase | undefined;

  const revision = (c: SharedCase) => JSON.stringify([triageFacts(c), stopRuleIds(c)]);

  async function process() {
    if (running) return;
    running = true;
    try {
      while (!closed && (active = pending.shift())) {
        const key = revision(active);
        const answer = await triageCase(active, models);
        if (!closed && revisions.get(active.id) === key) {
          answers.set(active.id, answer);
          onChange(new Map(answers));
        }
      }
    } finally {
      active = undefined;
      running = false;
    }
  }

  return {
    update(cases: SharedCase[]) {
      const current = new Set(cases.map(c => c.id));
      for (const id of revisions.keys()) {
        if (!current.has(id)) {
          revisions.delete(id);
          answers.delete(id);
        }
      }
      pending = cases.filter(c => {
        const key = revision(c);
        if (key !== revisions.get(c.id)) answers.delete(c.id);
        revisions.set(c.id, key);
        return !answers.has(c.id) && !(active?.id === c.id && revision(active) === key);
      }).sort((a, b) => Number(!!stopRuleIds(b).length) - Number(!!stopRuleIds(a).length));
      onChange(new Map(answers));
      void process();
    },
    close() { closed = true; pending = []; },
  };
}
