import { useApp, type AppContext } from '../../../app/context.svelte';
import { loadDirectory, updateDirectory, type CustomerDirectory } from '../customers/directory';
import { currentJob } from './jobs';
import { selection } from './selection';

/**
 * The local directory behind the job and payment screens. Every save goes through one
 * write transaction and the view always shows the stored result, never an optimistic copy.
 */
export function createJobStore(app: AppContext = useApp()) {
  let directory = $state.raw<CustomerDirectory | null>(null);
  let failed = $state(false);
  let error = $state('');
  let picked = $state<string | null>(selection.job);
  selection.job = null;

  function load() {
    failed = false;
    loadDirectory(app).then((d) => { directory = d; }, () => { failed = true; });
  }

  return {
    get directory() { return directory; },
    get failed() { return failed; },
    get error() { return error; },
    get job() { return directory ? currentJob(directory, picked, app.activeCaseId) : undefined; },
    customer(id: string) { return directory?.customers.find((c) => c.id === id); },
    load,
    pick(id: string | null) { picked = id; },
    /** Resolves to false when the change was refused or not stored; `error` says why. */
    async save(change: (d: CustomerDirectory) => CustomerDirectory): Promise<boolean> {
      error = '';
      try {
        directory = await updateDirectory(app, change);
        return true;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : 'Not saved on this device. Try again.';
        return false;
      }
    },
  };
}

export type JobStore = ReturnType<typeof createJobStore>;
