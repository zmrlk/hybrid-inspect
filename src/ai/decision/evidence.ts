import { pageSpans } from '../../domain/text';
import type { DocLibraryEntry, FieldAction } from '../../domain';
import type { PageLoader } from '../ask-manual/answer';

type PageSource = { pdfPage: number | null; quote: string };

/** Loads each verified pack text once. An unreadable page cannot support an instruction. */
export async function packEvidence(library: DocLibraryEntry[], loadPages: PageLoader) {
  const documents = await Promise.all(library.map(async entry => ({
    entry, pages: await loadPages(entry).catch(() => [] as string[]),
  })));

  return documentEvidence(documents);
}

export function documentEvidence(documents: readonly { entry: DocLibraryEntry; pages: readonly string[] | null }[]) {
  function citation(source: PageSource, entryId?: string | null) {
    const n = source.pdfPage;
    if (n === null || !Number.isSafeInteger(n) || n < 1) return null;
    const candidates = entryId === undefined ? documents : documents.filter(d => d.entry.id === entryId);
    const matches = [];
    for (const { entry, pages } of candidates) {
      if (entry.pages !== null && n > entry.pages) continue;
      if (!pages?.length) return null;
      if (!pages[n - 1]) continue;
      const spans = pageSpans(pages[n - 1], source.quote);
      if (spans.length > 1) return null;
      if (spans.length) matches.push({ docId: entry.id, url: entry.url, title: entry.title, pdfPage: n, quote: spans[0] });
    }
    return matches.length === 1 ? matches[0] : null;
  }

  function verifyAction(action: FieldAction): FieldAction[] {
    const source = citation(action.source, action.source.docId);
    if (!source || source.url !== action.source.url || action.source.source !== 'library') return [];
    const thresholds = action.thresholds?.flatMap(threshold => {
      const checked = citation(threshold.source, source.docId);
      return checked ? [{ ...threshold, source: { pdfPage: checked.pdfPage, quote: checked.quote } }] : [];
    });
    return [{ ...action, source: { ...action.source, quote: source.quote }, thresholds }];
  }

  return { citation, verifyAction };
}
