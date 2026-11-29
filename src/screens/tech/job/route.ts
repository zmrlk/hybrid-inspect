import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/job', side: 'tech', title: 'Job', slice: 'T13', permission: 'customer.local', component: Screen };
