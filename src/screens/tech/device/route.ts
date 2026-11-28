import type { ScreenRoute } from '../../../app/router';
import Station from './Station.svelte';

export const route: ScreenRoute = { path: '/tech/device', side: 'tech', title: 'Read & Identify', slice: 'DV4', permission: 'case.capture', component: Station };
