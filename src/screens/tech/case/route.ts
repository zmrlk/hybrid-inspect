import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/case', side: 'tech', title: 'Case', slice: 'T2', permission: 'case.read_own', component: Screen };
