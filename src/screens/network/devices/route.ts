import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/network/devices', side: 'network', title: 'Devices', slice: 'N8', permission: 'case.read_network', component: Screen };
