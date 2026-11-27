import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/messages', side: 'tech', title: 'Messages', slice: 'T9', permission: 'message.send', component: Screen };
