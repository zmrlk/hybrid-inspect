import type { ScreenRoute } from '../../../../app/router';
import Station from '../Station.svelte';

export const route: ScreenRoute = { path: '/tech/device/write', side: 'tech', title: 'Simulator Write', slice: 'DV4', permission: 'case.capture', component: Station };
