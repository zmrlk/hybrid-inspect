import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/network/dispatch', side: 'network', title: 'Visits and technicians', slice: 'N4', permission: 'workorder.assign', component: Screen };
