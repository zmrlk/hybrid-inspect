import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/close', side: 'tech', title: 'Close visit', slice: 'T8', permission: 'claim.submit', component: Placeholder };
