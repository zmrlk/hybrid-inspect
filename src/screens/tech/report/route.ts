import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/report', side: 'tech', title: 'Visit report', slice: 'T15', permission: 'customer.local', component: Screen };
