import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/check', side: 'tech', title: 'Check', slice: 'T4', permission: 'case.capture', component: Placeholder };
