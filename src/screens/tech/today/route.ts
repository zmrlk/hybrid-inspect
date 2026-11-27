import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/today', side: 'tech', title: 'Today', slice: 'T1', permission: 'case.read_own', component: Placeholder };
