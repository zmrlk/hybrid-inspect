import { fromStore } from 'svelte/store';
import { useApp } from '../../../app/context.svelte';
import { caseComposer, caseMessages, caseThumbnails, catalogCodes, markCaseRead, technicianCases } from './inbox';

/** Binds the inbox to the current role and sandbox. Only a case visible to this technician can be opened. */
export function useMessages() {
  const app = useApp();
  const technicianId = $derived(app.session.role.side === 'technician' && app.session.can('case.read_own') ? app.technicianId : null);
  const cases = $derived(fromStore(technicianCases(app.repo, technicianId)));
  const selected = $derived(cases.current?.find((item) => item.id === app.activeCaseId));
  const messages = $derived(fromStore(caseMessages(app.repo, selected?.id)));
  const composer = $derived(selected && technicianId && app.session.can('message.send')
    ? caseComposer(app.repo, app.session.uid, selected.id, { role: app.session.role.id, id: technicianId })
    : null);
  const reply = $derived(composer ? fromStore(composer) : null);
  const codes = $derived(fromStore(catalogCodes(app.repo)));
  const caseIds = $derived((cases.current ?? []).map((item) => item.id).join('\n'));
  const thumbnails = $derived(fromStore(caseThumbnails(app.repo, caseIds ? caseIds.split('\n') : [])));

  $effect(() => {
    if (selected && messages.current) markCaseRead(app.repo, app.session.uid, selected.id, messages.current);
  });

  return {
    get cases() { return cases.current; },
    get selected() { return selected; },
    get messages() { return messages.current; },
    get reply() { return reply?.current; },
    get codes() { return codes.current; },
    get thumbnails() { return thumbnails.current; },
    get canCapture() { return app.session.can('case.capture'); },
    open(id: string) { if (cases.current?.some((item) => item.id === id)) app.openCase(id); },
    edit(text: string) { composer?.edit(text); },
    send() { return composer?.send(); },
  };
}
