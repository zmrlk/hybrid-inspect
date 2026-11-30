// The Firebase SDK dispatches a UTF-8 JSON POST after adding its model configuration.
// Observe that boundary without retaining bodies or changing the request sent to fetch.
type Listener = (imageData: readonly string[], bytes: number) => void;
const listeners = new Set<Listener>();
let restoreFetch: (() => void) | undefined;

type Content = { parts?: { inlineData?: { mimeType?: string; data?: string } }[] };

function imageData(body: string): string[] {
  try {
    const contents: Content[] = JSON.parse(body).contents ?? [];
    return contents.flatMap(content => (content.parts ?? []).flatMap(({ inlineData }) =>
      inlineData?.mimeType?.startsWith('image/') && inlineData.data ? [inlineData.data] : []));
  } catch {
    return [];
  }
}

function observeFetch(): () => void {
  const original = globalThis.fetch;
  const measured: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const body = init?.body;
    if (init?.method === 'POST' && /:(?:streamGenerateContent|generateContent)(?:[?#]|$)/.test(url)
      && typeof body === 'string' && body.includes('"inlineData"')) {
      const images = imageData(body);
      if (images.length) {
        const bytes = new TextEncoder().encode(body).length;
        for (const notify of listeners) notify(images, bytes);
      }
    }
    return original.call(globalThis, input, init);
  };
  globalThis.fetch = measured;
  return () => { if (globalThis.fetch === measured) globalThis.fetch = original; };
}

export function observePhotoRequests(listener: Listener): () => void {
  if (!listeners.size) restoreFetch = observeFetch();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { restoreFetch?.(); restoreFetch = undefined; }
  };
}
