import {
  getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema,
  type ChatSession, type FunctionCall, type FunctionDeclaration, type Part,
} from 'firebase/ai';
import type { PartLine, ServiceCard, WarrantyVerdict } from '../contracts';
import { jsonBytes } from './resilience';
import { DEFAULT_WARRANTY_MODEL } from './warranty';

/** A catalogue row: the contract's PartLine plus the pump models it fits (`HX-450`). */
export interface CatalogPart extends PartLine { fits: string[] }

/** `demo_fixture` marks parts read from `public/demo/parts.json` instead of Firestore. */
export type CatalogSource = 'firestore' | 'demo_fixture';

export interface PartsCatalog { source: CatalogSource; list(): Promise<CatalogPart[]> }

/** `bytesSent` counts every chat request body, history included, because the SDK resends it each turn. */
export interface PartsResult { parts: PartLine[]; source: CatalogSource; bytesSent: number }

export const MAX_TOOL_ROUNDS = 2;

export class ToolRoundsExceededError extends Error {
  constructor() {
    super(`The model asked for parts data more than ${MAX_TOOL_ROUNDS} times; parts were not resolved.`);
    this.name = 'ToolRoundsExceededError';
  }
}

export const PART_TOOLS: FunctionDeclaration[] = [
  {
    name: 'lookupPart',
    description: 'Search the spare parts catalogue by part name, optionally only parts that fit a pump model such as HX-450.',
    parameters: Schema.object({
      properties: { query: Schema.string(), model: Schema.string() },
      optionalProperties: ['model'],
    }),
  },
  {
    name: 'checkStock',
    description: 'Get stock level and price in EUR for one exact part number from the catalogue.',
    parameters: Schema.object({ properties: { partNumber: Schema.string() } }),
  },
];

function catalogPart(v: unknown): CatalogPart {
  const p = v as Record<string, unknown>;
  const valid = typeof p?.partNumber === 'string' && typeof p.name === 'string'
    && Number.isInteger(p.inStock) && typeof p.priceEur === 'number'
    && Array.isArray(p.fits) && p.fits.every((f) => typeof f === 'string');
  if (!valid) throw new Error(`invalid catalogue row: ${JSON.stringify(v)}`);
  return { partNumber: p.partNumber as string, name: p.name as string, inStock: p.inStock as number, priceEur: p.priceEur as number, fits: p.fits as string[] };
}

export function demoCatalog(base = '/demo/'): PartsCatalog {
  let rows: Promise<CatalogPart[]> | undefined;
  return {
    source: 'demo_fixture',
    list: () => (rows ??= fetch(`${base}parts.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`parts.json: HTTP ${r.status}`))))
      .then((data: unknown[]) => data.map(catalogPart))),
  };
}

/** Reads the `parts` collection once per catalogue; the rules require a signed-in user. */
export function firestoreCatalog(): PartsCatalog {
  let rows: Promise<CatalogPart[]> | undefined;
  return {
    source: 'firestore',
    list: () => (rows ??= (async () => {
      const [{ firebaseApp }, { ensureSignedIn }, { collection, getDocs, getFirestore }] = await Promise.all([
        import('../firebase/app'), import('../firebase/auth'), import('firebase/firestore'),
      ]);
      await ensureSignedIn();
      const snap = await getDocs(collection(getFirestore(firebaseApp), 'parts'));
      return snap.docs.map((d) => catalogPart(d.data()));
    })()),
  };
}

/** Firestore once anonymous auth is on, otherwise the demo file. */
export async function defaultCatalog(): Promise<PartsCatalog> {
  const { authEnabled } = await import('../firebase/auth');
  return authEnabled ? firestoreCatalog() : demoCatalog();
}

const modelKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Runs one model function call against the catalogue. Only the declared tools exist; bad
 * names or arguments come back as `{ error }` so the model can correct itself.
 */
export async function dispatchToolCall(call: FunctionCall, catalog: PartsCatalog): Promise<Record<string, unknown>> {
  const args = (call.args ?? {}) as Record<string, unknown>;
  if (call.name === 'lookupPart') {
    if (typeof args.query !== 'string' || args.query.trim() === '') return { error: 'query must be a non-empty string' };
    if (args.model !== undefined && typeof args.model !== 'string') return { error: 'model must be a string' };
    const words = args.query.toLowerCase().split(/\s+/).filter(Boolean);
    const model = typeof args.model === 'string' ? modelKey(args.model) : null;
    const matches = (await catalog.list())
      .filter((p) => words.every((w) => `${p.partNumber} ${p.name}`.toLowerCase().includes(w)))
      .filter((p) => model === null || p.fits.some((f) => modelKey(f) === model))
      .slice(0, 5)
      .map(({ partNumber, name, fits }) => ({ partNumber, name, fits }));
    return { matches };
  }
  if (call.name === 'checkStock') {
    if (typeof args.partNumber !== 'string') return { error: 'partNumber must be a string' };
    const part = (await catalog.list()).find((p) => p.partNumber === args.partNumber);
    if (!part) return { error: `unknown part ${args.partNumber}` };
    const { partNumber, name, inStock, priceEur } = part;
    return { partNumber, name, inStock, priceEur };
  }
  return { error: `unknown function ${call.name}` };
}

const prompt = (card: ServiceCard, verdict: WarrantyVerdict) => `List the spare parts needed for this repair.
Use lookupPart to find parts that fit the pump model on the service card, then checkStock for each part you need.
Use only part numbers returned by the tools. When done, reply with a one-line summary.
Service card: ${JSON.stringify(card)}
Warranty reason: ${verdict.reason}
Repair steps: ${JSON.stringify(verdict.repairSteps)}`;

/**
 * Lets the model pick parts through the closed tool set. The result contains only parts the
 * model checked with `checkStock`, so stock and price always come from the catalogue.
 * @throws ToolRoundsExceededError after {@link MAX_TOOL_ROUNDS} rounds of tool calls.
 */
export async function findParts(
  card: ServiceCard,
  verdict: WarrantyVerdict,
  chat: Pick<ChatSession, 'sendMessage' | 'getHistory'>,
  catalog: PartsCatalog,
): Promise<PartsResult> {
  const checked = new Map<string, PartLine>();
  let bytesSent = 0;
  const send = async (message: string | Part[]) => {
    const parts = typeof message === 'string' ? [{ type: 'text', text: message }] : message;
    bytesSent += jsonBytes({ contents: [...(await chat.getHistory()), { role: 'user', parts }] });
    return chat.sendMessage(message);
  };
  let { response } = await send(prompt(card, verdict));
  for (let round = 0; ; round++) {
    const calls = response.functionCalls() ?? [];
    if (calls.length === 0) break;
    if (round === MAX_TOOL_ROUNDS) throw new ToolRoundsExceededError();
    const replies: Part[] = [];
    for (const call of calls) {
      const result = await dispatchToolCall(call, catalog);
      if (call.name === 'checkStock' && !('error' in result)) checked.set(result.partNumber as string, result as unknown as PartLine);
      replies.push({ type: 'functionResponse', functionResponse: { id: call.id, name: call.name, response: result } });
    }
    ({ response } = await send(replies));
  }
  return { parts: [...checked.values()], source: catalog.source, bytesSent };
}

/** Cloud-only chat with the parts tools; tool calls are executed by {@link findParts}, not the SDK. */
export async function createPartsChat(modelName = DEFAULT_WARRANTY_MODEL): Promise<ChatSession> {
  const { firebaseApp, assertCloudConfigured } = await import('../firebase/app');
  assertCloudConfigured();
  const model = getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: modelName, generationConfig: { temperature: 0 } },
  });
  return model.startChat({ tools: [{ functionDeclarations: PART_TOOLS }] });
}
