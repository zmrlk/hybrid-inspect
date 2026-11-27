import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/metrics', side: 'network', title: 'Results', slice: 'N7', permission: 'metrics.read', component: Placeholder };
