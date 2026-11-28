import type { ScreenRoute } from '../../../app/router';
import Screen from './Screen.svelte';

export const route: ScreenRoute = { path: '/network/claim', side: 'network', title: 'Warranty claim', slice: 'N3', permission: 'claim.decide', component: Screen };
