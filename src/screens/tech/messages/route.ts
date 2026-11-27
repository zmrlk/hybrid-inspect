import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/messages', side: 'tech', title: 'Messages', slice: 'T9', permission: 'message.send', component: Placeholder };
