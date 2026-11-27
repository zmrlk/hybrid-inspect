import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/partners', side: 'network', title: 'Partners', slice: 'N9', permission: 'partner.manage', component: Placeholder };
