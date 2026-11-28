import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/capture', side: 'tech', title: 'Capture', slice: 'T3', permission: 'case.capture', component: Screen };
