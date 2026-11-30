import { checkActionSource, docsForModel, type DocTarget } from '../../domain/docs/library';
import { sameIdentifier, sameManufacturer, validIdentifier } from '../../domain/text';
import type { DecisionInput } from './decide';
import { documentEvidence } from './evidence';
import type { DocLibraryEntry, FieldAction, PartStock } from '../../domain';

/** Every stock record for a requested part must identify it as fitting this model. */
export function partsFitModel(action: FieldAction, stock: readonly PartStock[], model: string): boolean {
  return action.parts.every(part => {
    const records = stock.filter(item => item.partNumber === part.partNumber);
    return records.length > 0 && records.every(item => item.fits.includes(model));
  });
}

/** A catalogue action can cite only a numbered page in its own pack. */
export function cataloguePageExists(action: FieldAction, docIds: readonly string[], entry?: DocLibraryEntry): boolean {
  const page = action.source.pdfPage;
  return !!entry && docIds.includes(entry.id) && entry.pages !== null && page !== null
    && Number.isSafeInteger(page) && page >= 1 && page <= entry.pages;
}

/** An approved action must belong to this device even when its technician services other brands. */
export function approvedForDevice(action: FieldAction, input: Pick<DecisionInput, 'pack' | 'library' | 'documents' | 'stock'>, target: DocTarget): boolean {
  if (action.packId !== input.pack.id || action.status !== 'approved' || !action.approvedBy
    || !sameManufacturer(action.filterBy.manufacturer, target.manufacturer) || !sameIdentifier(action.filterBy.family, input.pack.family)
    || !cataloguePageExists(action, input.pack.docIds, input.library.find(doc => doc.id === action.source.docId))) return false;
  if (!documentEvidence(input.documents).verifyAction(action).length) return false;
  if (!partsFitModel(action, input.stock, target.model)) return false;
  if (!validIdentifier(action.id) || action.parts.some(part => !validIdentifier(part.partNumber))) return false;
  try {
    checkActionSource(action, docsForModel(input.library, target), target);
    return true;
  } catch {
    return false;
  }
}

