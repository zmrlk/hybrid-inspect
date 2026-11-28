import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/approve', side: 'tech', title: 'Approve', slice: 'T6', permission: 'case.capture', component: Screen };
