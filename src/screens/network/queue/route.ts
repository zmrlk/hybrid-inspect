import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/queue', side: 'network', title: 'Cases and claims', slice: 'N1', permission: 'case.read_network', component: Placeholder };
