import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/profile', side: 'tech', title: 'Profile', slice: 'T10', component: Screen };
