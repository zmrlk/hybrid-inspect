import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/decision', side: 'tech', title: 'Decision', slice: 'T7', permission: 'case.read_own', component: Screen };
