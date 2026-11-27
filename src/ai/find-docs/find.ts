import { AIError, getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel, type GroundingMetadata } from 'firebase/ai';
import type { AiRun } from '../../lib/contracts';
import { InvalidModelOutputError } from '../../lib/contracts.validate';
import { docsForModel, type DocTarget } from '../../domain/docs/library';
import type { DocLibraryEntry } from '../../domain/records';
import { DOC_KINDS, type DocKind, type RoleId } from '../../domain/vocab';

export const DEFAULT_FIND_DOCS_MODEL = 'gemini-3.5-flash-lite';

/** Who proposes the found documents; a knowledge engineer verifies them later with `verifyDoc`. */
export interface Proposer { role: RoleId; id: string }

/**
 * Result of a documentation lookup. `proposals` are `web_search` entries in `proposed` status and
 * never back a field action until verified. `searchSuggestionsHtml` is the `searchEntryPoint`
 * snippet Google requires to be shown next to grounded results; proposals are empty without it.
 * `searchNotice` is set when the search could not run, so the screen says so instead of
 * presenting an empty result as "nothing found".
 */
export interface FoundDocs {
  outsideLibrary: boolean;
  library: DocLibraryEntry[];
  proposals: DocLibraryEntry[];
  searchSuggestionsHtml: string | null;
  searchNotice: string | null;
}

export const SEARCH_UNAVAILABLE = 'Search not available on this project';

// Grounding with Google Search has its own quota; a project without it answers 429 while the
// same model without the tool still works.
const isQuotaError = (e: unknown) => e instanceof AIError && e.customErrorData?.status === 429;

const NONE = 'NONE';

function prompt(target: DocTarget): string {
  return `Find the official documentation published by the manufacturer "${target.manufacturer}" for the device model "${target.model}".
Use Google Search. Accept only documents hosted by the manufacturer itself; skip retailers, forums and manual-aggregator sites.
Answer with one line per document, fields separated by a single TAB:
kind<TAB>language<TAB>title<TAB>url
kind is one of: ${DOC_KINDS.join(', ')}. language is an ISO 639-1 code. url is the direct address of the document page or PDF.
If the manufacturer or model does not exist, or no official document was found, answer exactly ${NONE}.`;
}

/** Hosts the search actually retrieved. Developer API chunks carry the host in `title`; `domain` only on Agent Platform. */
function groundedHosts(meta: GroundingMetadata | undefined): Set<string> {
  const hosts = new Set<string>();
  for (const chunk of meta?.groundingChunks ?? []) {
    for (const h of [chunk.web?.domain, chunk.web?.title]) if (h) hosts.add(h.trim().toLowerCase().replace(/^www\./, ''));
  }
  return hosts;
}

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase().replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

const isGrounded = (host: string, hosts: Set<string>) =>
  [...hosts].some((h) => host === h || host.endsWith(`.${h}`) || h.endsWith(`.${host}`));

// Stable id per network and URL, so proposing the same find twice yields the same entry.
function docId(networkId: string, url: string): string {
  let h = 0x811c9dc5;
  for (const c of `${networkId}|${url}`) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return `web-${h.toString(16).padStart(8, '0')}`;
}

/**
 * Turns the model answer into proposed entries. A line survives only with a known kind and a URL
 * whose host appears in the grounding chunks, so an answer without grounding metadata, or a URL
 * the model wrote from memory, yields nothing.
 */
export function parseProposals(
  text: string, meta: GroundingMetadata | undefined, target: DocTarget, proposer: Proposer, at: string,
): DocLibraryEntry[] {
  if (!meta?.searchEntryPoint?.renderedContent) return [];
  const hosts = groundedHosts(meta);
  const seen = new Set<string>();
  const out: DocLibraryEntry[] = [];
  for (const line of text.split('\n')) {
    const [kind, language, title, url] = line.split('\t').map((f) => f.trim());
    if (!url || !DOC_KINDS.includes(kind as DocKind) || !title || !/^[a-z]{2}$/i.test(language)) continue;
    const host = hostOf(url);
    if (!host || !isGrounded(host, hosts) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      id: docId(target.networkId, url), networkId: target.networkId, manufacturer: target.manufacturer,
      models: [target.model], kind: kind as DocKind, title, url, language: language.toLowerCase(), version: null,
      source: 'web_search', status: 'proposed', proposedBy: { ...proposer, at }, verifiedBy: null, pages: null,
    });
  }
  return out;
}

/** Cloud-only model with Grounding with Google Search. Imports the Firebase app lazily so tests do not start App Check. */
export async function createFindDocsModel(modelName = DEFAULT_FIND_DOCS_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, assertCloudConfigured } = await import('../../lib/firebase/app');
  assertCloudConfigured();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: modelName, tools: [{ googleSearch: {} }], generationConfig: { temperature: 0 } },
  });
}

/**
 * Looks up manufacturer documentation for a model the network library does not cover. Only the
 * manufacturer and model name leave the device; no photo, note or case data is sent. When the
 * library already has verified documents for the model, no search runs. No model answered on
 * either early return, so their origin is `manual`.
 * @throws InvalidModelOutputError when the answer did not come from the cloud model.
 */
export async function findOfficialDocs(
  target: DocTarget,
  library: readonly DocLibraryEntry[],
  model: Pick<GenerativeModel, 'generateContent'>,
  proposer: Proposer,
  now: () => string = () => new Date().toISOString(),
): Promise<AiRun<FoundDocs>> {
  const known = docsForModel(library, target);
  if (known.length > 0) {
    return { data: { outsideLibrary: false, library: known, proposals: [], searchSuggestionsHtml: null, searchNotice: null }, origin: 'manual', ms: 0 };
  }
  const request = prompt(target);
  const bytesSent = new TextEncoder().encode(request).length;
  const started = performance.now();
  let response;
  try {
    ({ response } = await model.generateContent(request));
  } catch (e) {
    if (!isQuotaError(e)) throw e;
    return {
      data: { outsideLibrary: true, library: [], proposals: [], searchSuggestionsHtml: null, searchNotice: SEARCH_UNAVAILABLE },
      origin: 'manual', ms: Math.round(performance.now() - started), bytesSent,
    };
  }
  const ms = Math.round(performance.now() - started);
  if (response.inferenceSource !== 'in_cloud') {
    throw new InvalidModelOutputError(`expected in_cloud inference, got ${response.inferenceSource}`, response.inferenceSource);
  }
  const meta = response.candidates?.[0]?.groundingMetadata;
  const proposals = parseProposals(response.text(), meta, target, proposer, now());
  return {
    data: {
      outsideLibrary: true, library: [], proposals,
      searchSuggestionsHtml: proposals.length > 0 ? meta!.searchEntryPoint!.renderedContent! : null,
      searchNotice: null,
    },
    origin: 'in_cloud', ms, bytesSent,
  };
}
