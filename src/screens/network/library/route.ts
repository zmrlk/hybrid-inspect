import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/network/library', side: 'network', title: 'Library', slice: 'N6', permission: 'library.read', component: Screen };
