import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/network/case', side: 'network', title: 'Case', slice: 'N2', permission: 'case.read_network', component: Screen };
