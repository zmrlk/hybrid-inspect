import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/check', side: 'tech', title: 'Check', slice: 'T4', permission: 'case.capture', component: Screen };
