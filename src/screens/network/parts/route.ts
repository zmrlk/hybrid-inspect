import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/parts', side: 'network', title: 'Parts', slice: 'N5', permission: 'parts.read', component: Placeholder };
