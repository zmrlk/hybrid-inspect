/**
 * The slice of IndexedDB the draft store uses (one object store, get/getAll/put/delete), enough to run it
 * under jsdom, which has no IndexedDB. Requests succeed on a microtask; a transaction completes once its
 * last request has run, or aborts and discards its writes.
 */
export function fakeIndexedDb(): IDBFactory {
  const databases = new Map<string, Map<string, Map<string, unknown>>>();

  function transaction(stores: Map<string, Map<string, unknown>>) {
    const staged = new Map<string, Map<string, unknown>>();
    const table = (n: string) => {
      if (!staged.has(n)) staged.set(n, new Map(stores.get(n)));
      return staged.get(n)!;
    };
    let open = 0;
    let finished = false;
    const tx: Record<string, unknown> & { abort(): void } = {
      oncomplete: null, onerror: null, onabort: null, error: null,
      abort() {
        finished = true;
        queueMicrotask(() => (tx.onabort as (() => void) | null)?.());
      },
      objectStore: (n: string) => {
        const call = (fn: () => unknown) => {
          const req: Record<string, unknown> = { onsuccess: null, onerror: null, result: undefined };
          open++;
          queueMicrotask(() => {
            if (finished) return;
            req.result = fn();
            (req.onsuccess as (() => void) | null)?.();
            if (--open === 0 && !finished) {
              finished = true;
              for (const [name, rows] of staged) stores.set(name, rows);
              queueMicrotask(() => (tx.oncomplete as (() => void) | null)?.());
            }
          });
          return req;
        };
        return {
          get: (k: string) => call(() => structuredClone(table(n).get(k))),
          put: (v: unknown, k: string) => call(() => table(n).set(k, structuredClone(v))),
          delete: (k: string) => call(() => table(n).delete(k)),
          getAll: () => call(() => [...table(n).values()].map((v) => structuredClone(v))),
        };
      },
    };
    return tx;
  }

  return {
    open(name: string) {
      const req: Record<string, unknown> = { onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        const fresh = !databases.has(name);
        if (fresh) databases.set(name, new Map());
        const stores = databases.get(name)!;
        req.result = {
          createObjectStore: (n: string) => stores.set(n, new Map()),
          transaction: () => transaction(stores),
          close: () => undefined,
        };
        if (fresh) (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  } as unknown as IDBFactory;
}
