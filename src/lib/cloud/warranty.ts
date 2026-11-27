import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema, type GenerativeModel, type Part } from 'firebase/ai';
import { WARRANTY_STATUSES, type AiRun, type ApprovedPayload, type WarrantyVerdict } from '../contracts';
import { InvalidModelOutputError, parseWarrantyVerdict } from '../contracts.validate';
import { CloudError, jsonBytes } from './resilience';
import { createPartsChat, defaultCatalog, findParts, type CatalogSource } from './tools';

export const DEFAULT_WARRANTY_MODEL = 'gemini-3.5-flash-lite';

/** The PDF sent to the model and its text per page, used to check the model's page and quote. */
export interface WarrantyDocument { pdf: Blob; pages: string[] }

export const WARRANTY_SCHEMA = Schema.object({
  properties: {
    status: Schema.enumString({ enum: [...WARRANTY_STATUSES] }),
    reason: Schema.string(),
    pdfPage: Schema.integer({ nullable: true }),
    quote: Schema.string({ nullable: true }),
    parts: Schema.array({ items: Schema.object({ properties: {
      partNumber: Schema.string(), name: Schema.string(), inStock: Schema.integer(), priceEur: Schema.number(),
    } }) }),
    repairSteps: Schema.array({ items: Schema.string() }),
    missingEvidence: Schema.array({ items: Schema.string() }),
  },
});

const INSTRUCTIONS = `You are a warranty assessor. Decide the claim using only the attached warranty PDF,
the service card and the photo. Rules:
- status COVERED or NOT_COVERED only when one clause decides it; give that clause's pdfPage (1-based)
  and copy one sentence from that page verbatim into quote.
- If the card or photo lacks what the PDF requires (legible serial number, identified faulty component,
  visible defect), use INSUFFICIENT_EVIDENCE, list what is missing in missingEvidence, and set pdfPage
  and quote to the clause that requires it, or null.
- Use NEEDS_REVIEW when clauses conflict or a human must inspect the unit.
- Leave parts empty; stock and prices come from a separate catalogue lookup.
- repairSteps: short imperative steps for the technician, empty when not covered.`;

/** Splits the text export of the PDF (`=== Page N ===` headers) into page texts, page 1 first. */
export function splitPages(text: string): string[] {
  return text.split(/^=== Page \d+ ===$/m).slice(1).map((p) => p.trim());
}

/** Fetches the synthetic warranty PDF and its text export from `public/demo/`. */
export async function loadWarrantyDocument(base = '/demo/'): Promise<WarrantyDocument> {
  const [pdf, text] = await Promise.all([
    fetch(`${base}warranty-hx.pdf`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`warranty PDF: HTTP ${r.status}`)))),
    fetch(`${base}warranty-hx.txt`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`warranty text: HTTP ${r.status}`)))),
  ]);
  return { pdf, pages: splitPages(text) };
}

const normalize = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

/**
 * Rejects a verdict whose page is outside the document, whose quote is not on that page,
 * or that decides coverage without citing the PDF.
 * @throws InvalidModelOutputError
 */
export function validateVerdict(verdict: WarrantyVerdict, pages: string[]): WarrantyVerdict {
  const reject = (msg: string): never => { throw new InvalidModelOutputError(msg, verdict); };
  const { pdfPage, quote, status } = verdict;
  if (pdfPage !== null && !(Number.isInteger(pdfPage) && pdfPage >= 1 && pdfPage <= pages.length)) {
    reject(`pdfPage ${pdfPage} is outside 1-${pages.length}`);
  }
  if ((status === 'COVERED' || status === 'NOT_COVERED') && (pdfPage === null || quote === null)) {
    reject(`${status} must cite a page and a quote`);
  }
  if (quote !== null) {
    if (pdfPage === null) reject('quote without pdfPage');
    else if (!normalize(pages[pdfPage - 1]).includes(normalize(quote))) reject(`quote is not on page ${pdfPage}`);
  }
  return verdict;
}

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Cloud-only model for the warranty verdict. Imports the Firebase app lazily so tests of this module do not start App Check. */
export async function createWarrantyModel(modelName = DEFAULT_WARRANTY_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, assertCloudConfigured } = await import('../firebase/app');
  assertCloudConfigured();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelName,
      generationConfig: { responseMimeType: 'application/json', responseSchema: WARRANTY_SCHEMA, temperature: 0 },
    },
  });
}

/**
 * Sends only the approved payload (card and masked image) with the warranty PDF to the cloud model.
 * @throws InvalidModelOutputError when the answer breaks the contract or cites the PDF wrongly.
 */
export async function resolveWarrantyInCloud(
  payload: ApprovedPayload,
  doc: WarrantyDocument,
  model: Pick<GenerativeModel, 'generateContent'>,
): Promise<AiRun<WarrantyVerdict>> {
  const parts: Part[] = [
    { type: 'text', text: INSTRUCTIONS },
    { type: 'text', text: `Service card:\n${JSON.stringify(payload.card)}` },
    { type: 'inlineData', inlineData: { mimeType: payload.image.type || 'image/jpeg', data: await base64(payload.image) } },
    { type: 'inlineData', inlineData: { mimeType: 'application/pdf', data: await base64(doc.pdf) } },
  ];
  const started = performance.now();
  const { response } = await model.generateContent(parts);
  const bytesSent = jsonBytes({ contents: [{ role: 'user', parts }] });
  const ms = Math.round(performance.now() - started);
  if (response.inferenceSource !== 'in_cloud') {
    throw new InvalidModelOutputError(`expected in_cloud inference, got ${response.inferenceSource}`, response.inferenceSource);
  }
  return { data: validateVerdict(parseWarrantyVerdict(response.text()), doc.pages), origin: 'in_cloud', ms, bytesSent };
}

/**
 * Entry point for the gateway, meant to run inside `runCloud` from `./resilience`. Takes the model
 * name and kill switch from Remote Config, resolves the claim in the cloud and, for a covered
 * claim, fills `parts` through the parts tools. `partsSource` says which catalogue answered.
 * @throws CloudError of kind `disabled` when Remote Config switches cloud escalation off.
 */
export async function resolveWarranty(payload: ApprovedPayload): Promise<AiRun<WarrantyVerdict> & { partsSource?: CatalogSource }> {
  const { getCloudConfig } = await import('../firebase/remote-config');
  const { cloudModel, escalationEnabled } = await getCloudConfig();
  if (!escalationEnabled) throw new CloudError('disabled');
  const [doc, model] = await Promise.all([loadWarrantyDocument(), createWarrantyModel(cloudModel)]);
  const run = await resolveWarrantyInCloud(payload, doc, model);
  if (run.data.status !== 'COVERED') return run;
  const { parts, source, bytesSent } = await findParts(payload.card, run.data, await createPartsChat(cloudModel), await defaultCatalog());
  return { ...run, data: { ...run.data, parts }, partsSource: source, bytesSent: (run.bytesSent ?? 0) + bytesSent };
}
