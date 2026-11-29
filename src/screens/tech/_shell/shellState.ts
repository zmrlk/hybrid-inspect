import type { AppContext } from '../../../app/context.svelte';
import type { ScreenRoute } from '../../../app/router';
import { t } from '../../../lib/i18n/index.svelte';

const caseRoutes = new Set([
  '/tech/case', '/tech/docs', '/tech/capture', '/tech/check', '/tech/mask', '/tech/approve',
  '/tech/decision', '/tech/close', '/tech/device',
]);

const sections = ['/tech/today', '/tech/customers', '/tech/capture', '/tech/messages', '/tech/profile'] as const;

type ShellContext = { session: Pick<AppContext['session'], 'can'> };

/** Hash links keep the active case in the query string while switching screens. */
export function shellState(app: ShellContext, routes: ReadonlyMap<string, Pick<ScreenRoute, 'permission'>>, path: string) {
  const capturing = ['/tech/capture', '/tech/check', '/tech/mask', '/tech/approve'].includes(path);
  const activePath = capturing ? '/tech/capture' : caseRoutes.has(path) ? '/tech/today' : path;
  const tabs = sections.flatMap(path => {
    const route = routes.get(path);
    if (!route || !app.session.can(route.permission)) return [];
    return [{
      href: '#' + path,
      label: t(`route.${path}`),
      current: activePath === path,
    }];
  });

  return { tabs };
}
