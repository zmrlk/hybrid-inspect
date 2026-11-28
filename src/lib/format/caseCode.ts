import { PROTOTYPE_CASE_CODES } from '../../data/memory/seed/prototype';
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
  return 'C-' + (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}
