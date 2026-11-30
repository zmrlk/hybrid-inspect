import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/docs', side: 'tech', title: 'Documentation', slice: 'T11', permission: 'library.read', component: Screen };
