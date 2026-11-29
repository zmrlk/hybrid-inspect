import { GoogleAIBackend, InferenceMode, getAI, getGenerativeModel, type GenerativeModel } from 'firebase/ai';
import { sourceRejection, type DocTarget } from '../../domain/docs/library';
import type { DocAnswer, DocLibraryEntry } from '../../domain/records';
import { CREATE_OPTIONS } from '../../lib/ai/onDevice';
import { citationRejection, NOT_FOUND, type AskManualResult } from './answer';

export const DEFAULT_EXCERPT_CLOUD_MODEL = 'gemini-3.5-flash-lite';
/** Longer questions go to the cloud with the whole PDF; Gemini Nano gets short questions over a few pages. */
export const SHORT_QUESTION = 120;
export const EXCERPT_PAGES = 3;

const STOP_WORDS = new Set(['the', 'and', 'for', 'what', 'when', 'how', 'does', 'can', 'with', 'this', 'that', 'should',
  'which', 'are', 'there', 'from', 'have', 'into', 'its', 'not', 'you', 'your', 'after', 'before', 'need', 'must']);

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]{2,}/gu)?.filter((w) => !STOP_WORDS.has(w)) ?? []);

/**
 * 1-based numbers of the pages that share the most question words, best first, at most `limit`.
 * Pages without any shared word are never picked.
 */
export function pickPages(question: string, pages: readonly string[], limit = EXCERPT_PAGES): number[] {
  const asked = words(question);
  return pages
    .map((text, i) => {
      const onPage = words(text);
      return { page: i + 1, score: [...asked].filter((w) => onPage.has(w)).length };
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.page - b.page)
    .slice(0, limit)
    .map((p) => p.page);
}

export const EXCERPT_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    answer: { type: 'string', maxLength: 300 },
    pdfPage: { type: ['integer', 'null'] },
    quote: { type: ['string', 'null'], maxLength: 400 },
  },
  required: ['found', 'answer', 'pdfPage', 'quote'],
};

export function excerptPrompt(question: string, pages: readonly string[], picked: readonly number[]): string {
  const text = picked.map((n) => `=== Page ${n} ===\n${pages[n - 1]}`).join('\n\n');
  return `You answer a field technician's question using only these pages of the manufacturer document.
Rules:
- Use only the pages below. Do not use any other knowledge.
- If they answer the question, set found to true, answer in one or two short sentences, set pdfPage to
  the page number from its "=== Page N ===" header and copy one sentence from that page verbatim into quote.
- Otherwise set found to false, answer to "", pdfPage and quote to null.
Question: ${question}

${text}`;
}

/** Gemini Nano when Chrome has it, the cloud model otherwise; the badge follows `inferenceSource`. */
export async function createExcerptModel(modelName = DEFAULT_EXCERPT_CLOUD_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, startAppCheck } = await import('../../lib/firebase/app');
  startAppCheck();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.PREFER_ON_DEVICE,
    onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint: EXCERPT_SCHEMA } },
    inCloudParams: {
      model: modelName,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: EXCERPT_SCHEMA, temperature: 0 },
    },
  });
}

export interface ExcerptInput {
  question: string;
  entry: DocLibraryEntry;
  target: DocTarget;
  /** Page texts of `entry`, page 1 first. */
  pages: readonly string[];
}

/**
 * Answers a short question from the pages of one verified library document that share its words.
 * The answer is shown only when its page was in the excerpt and its quote is on that page; otherwise
 * the result carries `NOT_FOUND`. No page in common means no model call.
 */
export async function askExcerpt(
  { question, entry, target, pages }: ExcerptInput,
  model: Pick<GenerativeModel, 'generateContent'>,
): Promise<AskManualResult> {
  const q = question.trim();
  if (!q) throw new Error('question is empty');
  const base: DocAnswer = {
    question: q, answer: NOT_FOUND, citations: [], outsideLibrary: false, searchEntryPoint: null,
    webSearchQueries: [], urlsRead: [], origin: 'manual', ms: 0, bytesSent: 0,
  };
  const refused = sourceRejection(entry, target);
  if (refused) return { docAnswer: base, rejected: refused };
  const picked = pickPages(q, pages);
  if (!picked.length) return { docAnswer: base, rejected: 'no page shares a word with the question' };

  const prompt = excerptPrompt(q, pages, picked);
  const started = performance.now();
  const { response } = await model.generateContent(prompt);
  const origin = response.inferenceSource;
  if (origin !== 'on_device' && origin !== 'in_cloud') throw new Error(`unknown inference source ${String(origin)}`);
  const run: DocAnswer = {
    ...base, origin, ms: Math.round(performance.now() - started),
    bytesSent: origin === 'in_cloud' ? new TextEncoder().encode(prompt).length : 0,
  };
  const reject = (why: string): AskManualResult => ({ docAnswer: run, rejected: why });

  let raw: { found?: unknown; answer?: unknown; pdfPage?: unknown; quote?: unknown };
  // Gemini Nano sometimes wraps the JSON in a Markdown code fence despite the response constraint.
  const text = response.text().trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { raw = JSON.parse(text); } catch { return reject('answer is not JSON'); }
  if (raw?.found !== true || typeof raw.answer !== 'string' || !raw.answer.trim()) return reject('the pages do not answer the question');
  const quote = typeof raw.quote === 'string' ? raw.quote : null;
  const stated = typeof raw.pdfPage === 'number' ? raw.pdfPage : null;
  // The page shown is the excerpt page that holds the quote, so a miscounted page number cannot misplace it.
  const pdfPage = quote === null ? stated
    : [stated, ...picked].find((n) => n !== null && picked.includes(n) && citationRejection({ found: true, answer: '', pdfPage: n, quote }, pages) === null) ?? stated;
  if (pdfPage !== null && !picked.includes(pdfPage)) return reject(`pdfPage ${pdfPage} was not in the excerpt`);
  const why = citationRejection({ found: true, answer: raw.answer, pdfPage, quote }, pages);
  if (why) return reject(why);
  return {
    docAnswer: {
      ...run, answer: raw.answer.trim(),
      citations: [{ docId: entry.id, url: entry.url, source: entry.source, pdfPage, quote: quote! }],
    },
    rejected: null,
  };
}
