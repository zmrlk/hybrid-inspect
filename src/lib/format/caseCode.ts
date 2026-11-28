import { PROTOTYPE_CASE_CODES, PROTOTYPE_QUEUE } from '../../data/memory/seed/prototype';
import type { SharedCase } from '../../domain';

/** The technician-facing label. Navigation and repository lookups use the full record ID. */
export function caseCode({ id }: Pick<SharedCase, 'id'>): string {
  if (/^C-\d+$/.test(id)) return id;
  if (Object.hasOwn(PROTOTYPE_CASE_CODES, id)) {
    return PROTOTYPE_CASE_CODES[id as keyof typeof PROTOTYPE_CASE_CODES];
  }

  // FNV-1a includes every character, including the shared prefix of generated IDs.
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  // ponytail: four digits keep the label the technician reads aloud short; two live cases share one
  // label about once in 9000 pairs, so lookups always use the full ID.
  let n = 1000 + ((hash >>> 0) % 9000);
  while (RESERVED.has('C-' + n)) n = n === 9999 ? 1000 : n + 1;
  return 'C-' + n;
}

/** Codes of the demo cases; a live case never shows one of them. */
const RESERVED = new Set<string>([...Object.values(PROTOTYPE_CASE_CODES), ...Object.keys(PROTOTYPE_QUEUE)]);
