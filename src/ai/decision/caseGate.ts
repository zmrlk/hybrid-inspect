import type { FieldAction } from '../../domain';
import type { DocTarget } from '../../domain/docs/library';
import type { DecisionInput } from './decide';
import { approvedForDevice } from './catalogue';
import { evaluateStopRules, type StopInput, type StopRulePack, type StopVerdict, type StopHit } from '../../rules/stop';
/** Fold independent observations without joining private notes into the shared card. */
function caseSafety(inputs: StopInput[], retained: readonly string[] = [], packs?: readonly StopRulePack[]): StopVerdict {
  if (!inputs.length) return { hits: [], stopRuleIds: [], kind: 'escalate', unchecked: true,
    nextStep: 'Ask the network to review the case.', steps: [], fieldActionId: null } satisfies StopVerdict;
  const hits = new Map<string, StopHit>();
  const verdicts = inputs.map(input => evaluateStopRules(input, null, packs, retained));
  for (const verdict of verdicts) for (const hit of verdict.hits) hits.set(hit.ruleId, hit);
  const strongest = (['stop', 'escalate', 'file_warranty_claim'] as const)
    .map(kind => verdicts.find(verdict => verdict.kind === kind)).find(Boolean);
  const verdict: StopVerdict = {
    ...(strongest ?? verdicts[0]), hits: [...hits.values()], stopRuleIds: [...hits.keys()],
  };
  return verdict;
}


interface CaseEvidence {
  observations: StopInput[];
  models?: readonly string[];
  retained?: readonly string[];
  stopped?: boolean;
  rules?: readonly StopRulePack[];
  catalogue?: Pick<DecisionInput, 'actions' | 'stock' | 'pack' | 'library' | 'documents'>;
  target?: DocTarget;
}

/** Decide safety before exposing any action. Callers supply local evidence without exporting it. */
export function caseGate({ observations, models = [], retained = [], stopped, rules, catalogue, target }: CaseEvidence) {
  const verdict = caseSafety(observations, retained, rules);
  const identities = [...new Set(models)];
  const conflictingModels = identities.length > 1 ? identities : [];
  const repairBlocked = !!stopped || !!verdict.kind || conflictingModels.length > 0;
  const actions: FieldAction[] = !repairBlocked && catalogue && target
    ? catalogue.actions.filter(action => approvedForDevice(action, catalogue, target)) : [];
  return { verdict, conflictingModels, repairBlocked, actions };
}
