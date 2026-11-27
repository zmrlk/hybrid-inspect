import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/capture', side: 'tech', title: 'Capture', slice: 'T3', permission: 'case.capture', component: Placeholder };
