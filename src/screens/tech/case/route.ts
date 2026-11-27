import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/case', side: 'tech', title: 'Case', slice: 'T2', permission: 'case.read_own', component: Placeholder };
