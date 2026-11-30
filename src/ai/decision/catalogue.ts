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
