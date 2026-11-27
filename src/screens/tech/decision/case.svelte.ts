import { useApp } from '../../../app/context.svelte';
import type { ConnectionStatus } from '../../../data/firestore/repository';
import type { SharedCase } from '../../../domain';

/** The selected case is visible only while the session can read it as its assigned technician. */
export function useAssignedCase() {
  const app = useApp();
  let current = $state.raw<SharedCase | null | undefined>(undefined);
  let online = $state(navigator.onLine);
  let status = $state.raw<ConnectionStatus | null>(null);

  $effect(() => {
    const sync = () => { online = navigator.onLine; };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  });
  $effect(() => {
    status = null;
    const repo = app.repo;
    if ('watchStatus' in repo && typeof repo.watchStatus === 'function') {
      return repo.watchStatus((value: ConnectionStatus) => { status = value; });
    }
  });
  $effect(() => {
    current = undefined;
    const technicianId = app.technicianId;
    if (!technicianId) { current = null; return; }
    return app.repo.subscribe('cases', { id: app.activeCaseId, technicianId }, records => {
      current = records[0] ?? null;
    });
  });
  return {
    app, get current() { return current; }, get unavailable() { return !!(status?.released || status?.error); },
    get connected() { return online && (status?.online ?? true); },
  };
}
