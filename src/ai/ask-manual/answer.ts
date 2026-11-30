import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema, type GenerativeModel, type GenerateContentResponse } from 'firebase/ai';
import { sourceRejection, type DocTarget } from '../../domain/docs/library';
import type { DocAnswer, DocLibraryEntry } from '../../domain/records';
import { contactKinds, PayloadRejectedError } from '../../lib/privacy/payload';
import { quotedSentence } from './sentence';
import { privacyStrings } from '../../lib/privacy/strings';
import { splitPages } from '../../lib/cloud/warranty';

export const DEFAULT_ASK_MODEL = 'gemini-3.5-flash-lite';

/** Shown instead of advice whenever the answer cannot be traced to a page of the document. */
export const NOT_FOUND = 'Not found in the documentation';

const RETRIEVED = 'URL_RETRIEVAL_STATUS_SUCCESS';

export const ASK_SCHEMA = Schema.object({
  properties: {
    found: Schema.boolean(),
    pdfPage: Schema.integer({ nullable: true }),
    quote: Schema.string({ nullable: true }),
  },
});

interface RawAnswer { found: boolean; answer?: string; pdfPage: number | null; quote: string | null }

const instructions = (url: string, question: string) => `You answer a field technician's question using only the
manufacturer document at this URL: ${url}
Rules:
- Read the document at the URL. Do not use any other knowledge or source.
- If the document answers the question, set found to true,
  give the 1-based pdfPage of the page that answers it and copy one sentence from that page verbatim
  into quote, in the document's original language.
- If the document does not answer the question, set found to false, pdfPage and quote to null.
Question: ${question}`;

export interface AskManualResult {
  docAnswer: DocAnswer;
  /** Why the model's answer was withheld; null when it was shown with its citation. */
  rejected: string | null;
}

/** Page texts of a library PDF, page 1 first. */
export type PageLoader = (entry: DocLibraryEntry) => Promise<string[]>;

/** Reads the `=== Page N ===` text export published next to each library PDF (`x.pdf` → `x.txt`). */
export const loadPageTexts: PageLoader = async (entry) => {
  const res = await fetch(entry.url.replace(/\.pdf$/i, '.txt'));
  if (!res.ok) throw new Error(`page text of ${entry.id}: HTTP ${res.status}`);
  return splitPages(await res.text());
};

/** Link that opens the cited page in the browser's PDF viewer. */
export function citationHref(citation: { url: string; pdfPage: number | null }): string {
  return citation.pdfPage === null ? citation.url : `${citation.url}#page=${citation.pdfPage}`;
}

function parseRaw(text: string): RawAnswer | string {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return 'answer is not JSON'; }
  const o = v as Partial<RawAnswer> | null;
  if (!o || typeof o.found !== 'boolean') return 'answer misses found';
  if (o.pdfPage !== null && o.pdfPage !== undefined && typeof o.pdfPage !== 'number') return 'pdfPage is not a number';
  if (o.quote !== null && o.quote !== undefined && typeof o.quote !== 'string') return 'quote is not a string';
  return { found: o.found, pdfPage: o.pdfPage ?? null, quote: o.quote ?? null };
}

/** Resolves the model's selection to original text on one numbered page. */
export function citedPassage(raw: Pick<RawAnswer, 'pdfPage' | 'quote'>, pages: readonly string[]) {
  const { pdfPage, quote } = raw;
  if (pdfPage === null || quote === null || !quote.trim()) return { error: 'answer cites no page or quote' } as const;
  if (!Number.isInteger(pdfPage) || pdfPage < 1 || pdfPage > pages.length) return { error: `pdfPage ${pdfPage} is outside 1-${pages.length}` } as const;
  const sentence = quotedSentence(pages[pdfPage - 1], quote);
  if (sentence === null) return { error: `quote is not on page ${pdfPage}` } as const;
  return { pdfPage, quote: sentence } as const;
}

export function citationRejection(raw: RawAnswer, pages: readonly string[]): string | null {
  return citedPassage(raw, pages).error ?? null;
}

function urlsRead(response: GenerateContentResponse): DocAnswer['urlsRead'] {
  return (response.candidates?.[0]?.urlContextMetadata?.urlMetadata ?? [])
    .map((m) => ({ url: m.retrievedUrl ?? '', status: m.urlRetrievalStatus ?? 'URL_RETRIEVAL_STATUS_UNSPECIFIED' }))
    .filter((m) => m.url);
}

/** Cloud-only model with URL context. Imports the Firebase app lazily so tests of this module do not start App Check. */
export async function createAskModel(modelName = DEFAULT_ASK_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, assertCloudConfigured } = await import('../../lib/firebase/app');
  assertCloudConfigured();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelName,
      tools: [{ urlContext: {} }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: ASK_SCHEMA, temperature: 0 },
    },
  });
}

/** Check locally before either SDK route can send the free-form question. */
export function checkedQuestion(question: string, customerNames?: readonly string[]): string {
  const q = question.trim();
  if (!q) throw new Error('question is empty');
  if (contactKinds(q, customerNames).length) throw new PayloadRejectedError('contact_data', privacyStrings.privateQuestion);
  return q;
}

export interface AskManualInput {
  /** Question text the technician approved for the cloud; no photo, note or customer data. */
  question: string;
  /** Device-only names for the privacy check, never included in the prompt. */
  customerNames: readonly string[];
  entry: DocLibraryEntry;
  target: DocTarget;
}

/**
 * Answers an approved question from one verified library PDF through Firebase AI Logic
 * (`ONLY_IN_CLOUD`, URL context). The answer is shown only when the model read the URL and its
 * page and quote are found in the document text; otherwise the result carries `NOT_FOUND` and
 * no citation. An unverified or non-matching document is refused before any request.
 */
export async function askManual(
  { question, customerNames, entry, target }: AskManualInput,
  model: Pick<GenerativeModel, 'generateContent'>,
  loadPages: PageLoader = loadPageTexts,
): Promise<AskManualResult> {
  const q = checkedQuestion(question, customerNames);
  const base: DocAnswer = {
    question: q, answer: NOT_FOUND, citations: [], outsideLibrary: false, searchEntryPoint: null,
    webSearchQueries: [], urlsRead: [], origin: 'manual', ms: 0, bytesSent: 0,
  };
  const refused = sourceRejection(entry, target);
  if (refused) return { docAnswer: base, rejected: refused };

  let pages: string[];
  try { pages = await loadPages(entry); } catch (e) { return { docAnswer: base, rejected: `no page text: ${(e as Error).message}` }; }
  if (!pages.length) return { docAnswer: base, rejected: 'page text is empty' };

  const prompt = instructions(entry.url, q);
  const started = performance.now();
  const { response } = await model.generateContent([{ type: 'text', text: prompt }]);
  const ms = Math.round(performance.now() - started);

  // The badge shows where the model actually ran; this call never uses the on-device model.
  if (response.inferenceSource !== 'in_cloud') throw new Error(`expected in_cloud inference, got ${response.inferenceSource}`);
  const read = urlsRead(response);
  const withRun: DocAnswer = { ...base, origin: response.inferenceSource, urlsRead: read, ms, bytesSent: new TextEncoder().encode(prompt).length };
  const reject = (why: string): AskManualResult => ({ docAnswer: withRun, rejected: why });

  if (!read.some((u) => u.url === entry.url && u.status === RETRIEVED)) return reject(`document ${entry.url} was not read`);
  const raw = parseRaw(response.text());
  if (typeof raw === 'string') return reject(raw);
  if (!raw.found) return reject('the document does not answer the question');
  const passage = citedPassage(raw, pages);
  if (passage.error !== undefined) return reject(passage.error);
  return {
    docAnswer: {
      ...withRun,
      answer: passage.quote,
      citations: [{ docId: entry.id, url: entry.url, source: entry.source, pdfPage: passage.pdfPage, quote: passage.quote }],
    },
    rejected: null,
  };
}
