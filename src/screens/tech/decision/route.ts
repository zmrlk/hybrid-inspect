import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/decision', side: 'tech', title: 'Decision', slice: 'T7', permission: 'case.read_own', component: Placeholder };
