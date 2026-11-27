import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/docs', side: 'tech', title: 'Documentation', slice: 'T11', permission: 'library.read', component: Placeholder };
