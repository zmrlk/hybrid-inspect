import type { ScreenRoute } from '../../../../app/router';
import Station from '../Station.svelte';

export const route: ScreenRoute = { path: '/tech/device/verify', side: 'tech', title: 'Before / After', slice: 'DV4', permission: 'case.capture', component: Station };
