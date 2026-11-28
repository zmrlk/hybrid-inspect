import type { AppContext } from '../../../app/context.svelte';
import type { ScreenRoute } from '../../../app/router';

const caseRoutes = new Set([
  '/tech/case', '/tech/docs', '/tech/capture', '/tech/check', '/tech/mask', '/tech/approve',
  '/tech/decision', '/tech/close', '/tech/device', '/tech/legacy-intake',
]);

const sections = [
  { path: '/tech/today', label: 'Today' },
  { path: '/tech/customers', label: 'Customers' },
  { path: '/tech/capture', label: 'Capture' },
  { path: '/tech/messages', label: 'Messages' },
  { path: '/tech/profile', label: 'Profile' },
];

type ShellContext = { session: Pick<AppContext['session'], 'can'> };

/** Hash links keep the active case in the query string while switching screens. */
export function shellState(app: ShellContext, routes: ReadonlyMap<string, Pick<ScreenRoute, 'permission'>>, path: string) {
  const activePath = caseRoutes.has(path) ? '/tech/today' : path;
  const tabs = sections.flatMap(section => {
    const route = routes.get(section.path);
    if (!route || !app.session.can(route.permission)) return [];
    return [{
      href: '#' + section.path,
      label: section.label,
      current: activePath === section.path,
    }];
  });

  return { tabs };
}
