import type { AppContext } from '../../../app/context.svelte';
import type { ScreenRoute } from '../../../app/router';

const sections = [
  { path: '/tech/today', label: 'Today', details: ['/tech/case', '/tech/docs'] },
  { path: '/tech/customers', label: 'Customers', details: [] },
  { path: '/tech/capture', label: 'Capture', details: [
    '/tech/check', '/tech/mask', '/tech/approve', '/tech/decision', '/tech/close', '/tech/device', '/tech/legacy-intake',
  ] },
  { path: '/tech/messages', label: 'Messages', details: [] },
  { path: '/tech/profile', label: 'Profile', details: [] },
];

type ShellContext = Pick<AppContext, 'pendingCaseCount'> & { session: Pick<AppContext['session'], 'can'> };

/** Hash links keep the active case in the query string while switching screens. */
export function shellState(app: ShellContext, routes: ReadonlyMap<string, Pick<ScreenRoute, 'permission'>>, path: string, online: boolean) {
  const tabs = sections.flatMap(section => {
    const route = routes.get(section.path);
    if (!route || !app.session.can(route.permission)) return [];
    return [{
      href: '#' + section.path,
      label: section.label,
      current: path === section.path || section.details.includes(path),
    }];
  });

  const count = app.pendingCaseCount;
  let queueStatus = '';
  if (app.session.can('case.capture') && (!online || count !== null)) {
    const queue = count === null ? 'Send queue unavailable' : `${count} ${count === 1 ? 'case' : 'cases'} waiting to send`;
    queueStatus = online ? queue : 'Offline · ' + queue;
  }
  return { tabs, queueStatus };
}
