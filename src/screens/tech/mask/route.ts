import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/mask', side: 'tech', title: 'Mask', slice: 'T5', permission: 'case.capture', component: Screen };
