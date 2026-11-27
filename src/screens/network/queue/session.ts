import { createMemoryRepository } from '../../../data/memory/memoryRepository';
import { DEMO_SEED } from '../../../data/memory/seed';
let repo: ReturnType<typeof createMemoryRepository>;
export function useApp() {
  return {
    repo: repo ??= createMemoryRepository('queue-preview', DEMO_SEED),
    openCase(id: string) {
      const url = new URL(location.href);
      url.searchParams.set('case', id);
      history.replaceState(history.state, '', url);
    },
  };
}
