import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/network/library', side: 'network', title: 'Library', slice: 'N6', permission: 'library.read', component: Placeholder };
