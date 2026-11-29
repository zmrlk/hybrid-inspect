import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/tech/payment', side: 'tech', title: 'Payment', slice: 'T14', permission: 'customer.local', component: Screen };
