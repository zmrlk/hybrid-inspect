import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/today', side: 'tech', title: 'Today', slice: 'T1', permission: 'case.read_own', component: Screen };
