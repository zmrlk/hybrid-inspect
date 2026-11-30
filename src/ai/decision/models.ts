import type { DevicePack } from '../../domain';
import { canonicalModel } from '../../domain/packs/match';

const words = (text: string) => text.toUpperCase().match(/[\p{L}\p{N}-]+/gu) ?? [];

/** Consume the longest model name at each position, so a variant and a separately named device stay distinct. */
export function modelsIn(description: string, packs: DevicePack[]): string[] {
  const exact = packs.flatMap(pack => canonicalModel(pack, description) ?? []);
  if (exact.length) return [...new Set(exact)];
  const tokens = words(description);
  const models = packs.flatMap(pack => pack.models.map(model => ({ model, tokens: words(model) })))
    .filter(m => m.tokens.length).sort((a, b) => b.tokens.length - a.tokens.length);
  const matches = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const match = models.find(m => m.tokens.every((word, j) => tokens[i + j] === word));
    if (match) {
      matches.add(match.model);
      i += match.tokens.length - 1;
    }
  }
  return [...matches];
}
