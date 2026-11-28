import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/admin', side: 'network', title: 'Admin', slice: 'N10', permission: 'membership.manage', component: Placeholder };
