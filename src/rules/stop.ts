/**
 * Manufacturer stop rules. They run after the model proposes a decision and always win:
 * a matched rule clears the repair steps and replaces the proposal with the rule's own next step.
 * Image evaluation is out of scope here; this module reads only text, error codes and severity.
 */
import { hasForbiddenText, normalizeText, validIdentifier } from '../domain/text';
import { SEVERITIES, type Severity } from '../lib/contracts';
import { DomainValidationError, StopRuleSpec, arr, parse, type DecisionKind, type ServiceDecision, type StopRule } from '../domain';
import data from './stop-rules.json';

export interface StopRulePack {
  packId: string;
  packVersion: string;
  rules: StopRule[];
}

export interface StopInput {
  packId: string;
  packVersion: string;
  symptom: string | null;
  errorCodes: readonly string[];
  severity: Severity | null;
}

export type Proposal = Pick<ServiceDecision, 'kind' | 'fieldActionId' | 'steps'>;

export interface StopHit {
  ruleId: string;
  title: string;
  message: string;
  decision: StopRule['decision'];
  source: StopRule['source'];
}

export interface StopVerdict {
  hits: StopHit[];
  stopRuleIds: string[];
  /** `null` when nothing matched and no proposal was given. */
  kind: DecisionKind | null;
  fieldActionId: string | null;
  steps: string[];
  /** The safe next step from the strongest matched rule, or the escalation for a pack without rules; `null` otherwise. */
  nextStep: string | null;
  /** True when the pack has no stop rules on file, so no repair proposal can be cleared as safe. */
  unchecked: boolean;
}

export class UnknownPackVersionError extends Error {
  constructor(packId: string, packVersion: string) {
    super(`no stop rules for ${packId} version ${packVersion}`);
    this.name = 'UnknownPackVersionError';
  }
}

export const NO_STOP_RULES = 'No stop rules for this pack. Do not repair on site; escalate to the network.';

/** Most restrictive first: when several rules match, the first kind present wins. */
const STRENGTH: readonly StopRule['decision'][] = ['stop', 'escalate', 'file_warranty_claim'];

export function loadStopRulePacks(raw: unknown): StopRulePack[] {
  const packs = (raw as { packs?: unknown }).packs;
  if (!Array.isArray(packs)) throw new DomainValidationError('$.packs', 'expected array', raw);
  return packs.map((p, i) => {
    const { packId, packVersion, rules } = p as Record<string, unknown>;
    if (typeof packId !== 'string' || typeof packVersion !== 'string') {
      throw new DomainValidationError(`$.packs[${i}]`, 'expected packId and packVersion', p);
    }
    const parsed = parse(arr(StopRuleSpec), rules, `$.packs[${i}].rules`);
    const foreign = parsed.find((r) => r.packId !== packId);
    if (foreign) throw new DomainValidationError(`$.packs[${i}]`, `rule ${foreign.id} belongs to ${foreign.packId}`, p);
    return { packId, packVersion, rules: parsed };
  });
}

export const STOP_RULE_PACKS: readonly StopRulePack[] = loadStopRulePacks(data);

// STOP matches word sequences across punctuation (for example, dry-running).
// Combining marks belong to their letter; variation selectors delimit words even after a letter.
const wordTokens = /(?:\p{L}(?:(?!\p{Variation_Selector})\p{M})*|\p{N})+/gu;
const words = (s: string) => normalizeText(s).match(wordTokens)?.join(' ') ?? '';
const rank = (s: Severity) => SEVERITIES.indexOf(s);

function matches(rule: StopRule, input: StopInput): boolean {
  const { symptomKeywords, errorCodes, severityAtLeast } = rule.when;
  const text = ' ' + words(input.symptom ?? '');
  const codes = new Set(input.errorCodes.map((c) => c.trim().toLowerCase()));
  const byText = symptomKeywords.some((keyword) => {
    const prefix = words(keyword);
    return prefix.length > 0 && text.includes(' ' + prefix);
  });
  const byCode = errorCodes.some((c) => codes.has(c.trim().toLowerCase()));
  if (symptomKeywords.length + errorCodes.length === 0) {
    return severityAtLeast !== null && input.severity !== null && rank(input.severity) >= rank(severityAtLeast);
  }
  if (!byText && !byCode) return false;
  // Unknown severity must not suppress a rule whose symptom or code already matched.
  return severityAtLeast === null || input.severity === null || rank(input.severity) >= rank(severityAtLeast);
}

/**
 * Evaluates the stop rules of exactly this pack version. A known pack with an unknown version
 * throws instead of silently running without rules. A pack with no entry fails closed: the verdict
 * escalates, because a missing rule set cannot show that a repair is safe. A pack that has no stop
 * rules declares an entry with an empty rule list.
 */
export function evaluateStopRules(
  input: StopInput,
  proposal: Proposal | null = null,
  packs: readonly StopRulePack[] = STOP_RULE_PACKS,
  retainedRuleIds: readonly string[] = [],
): StopVerdict {
  const forPack = packs.filter((p) => p.packId === input.packId);
  const pack = forPack.find((p) => p.packVersion === input.packVersion);
  if (forPack.length > 0 && !pack) throw new UnknownPackVersionError(input.packId, input.packVersion);
  if (hasForbiddenText(input.symptom) || hasForbiddenText(input.errorCodes)) {
    return { hits: [], stopRuleIds: [], kind: 'escalate', fieldActionId: null, steps: [], unchecked: true,
      nextStep: 'The service card contains disallowed characters. Ask the network to review the case.' };
  }
  if (!pack) {
    return {
      hits: [], stopRuleIds: [], kind: 'escalate', fieldActionId: null, steps: [], nextStep: NO_STOP_RULES, unchecked: true,
    };
  }

  const malformed = retainedRuleIds.some(id => !validIdentifier(id));
  const retained = new Set(retainedRuleIds);
  const hits: StopHit[] = pack.rules
    .filter(r => matches(r, input) || (!malformed && retained.has(r.id)))
    .map((r) => ({ ruleId: r.id, title: r.title, message: r.message, decision: r.decision, source: r.source }));

  if (hits.length === 0) {
    if (malformed) return {
      hits, stopRuleIds: [], kind: 'escalate', fieldActionId: null, steps: [], unchecked: true,
      nextStep: 'A stored stop rule ID is malformed. Ask the network to review the case.',
    };
    return {
      hits, stopRuleIds: [], kind: proposal?.kind ?? null, fieldActionId: proposal?.fieldActionId ?? null,
      steps: proposal ? [...proposal.steps] : [], nextStep: null, unchecked: false,
    };
  }
  const strongest = STRENGTH.map((d) => hits.find((h) => h.decision === d)).find((h) => h !== undefined)!;
  return {
    hits, stopRuleIds: hits.map((h) => h.ruleId), kind: strongest.decision, fieldActionId: null,
    steps: [], nextStep: strongest.message, unchecked: false,
  };
}
