import type { DevicePack, ServiceCardRecord } from '../domain';
import { STOP_RULE_PACKS, type StopInput } from './stop';

/** Only whole display codes from the pack may become extra decision evidence. */
export function codesIn(text: string, codes: readonly string[]): string[] {
  const tokens = new Set(text.toUpperCase().split(/[^A-Z0-9-]+/));
  return [...new Set(codes.map(code => code.trim().toUpperCase()))].filter(code => code && tokens.has(code));
}

/** The same card evidence goes to the decision engine and both pre-approval screens. */
export function cardStopInput(
  pack: DevicePack, card: Pick<ServiceCardRecord, 'symptom' | 'severity'>, displayCode?: string | null,
): StopInput {
  const rules = STOP_RULE_PACKS.find(p => p.packId === pack.id && p.packVersion === pack.version)?.rules ?? [];
  const errorCodes = codesIn([card.symptom, displayCode].join(' '), rules.flatMap(rule => rule.when.errorCodes));
  return { packId: pack.id, packVersion: pack.version, symptom: card.symptom, severity: card.severity, errorCodes };
}
