import type { ScreenRoute } from '../../../../app/router';
import Station from '../Station.svelte';

export const route: ScreenRoute = { path: '/tech/device/sanitize', side: 'tech', title: 'Log Sanitization', slice: 'DV4', permission: 'case.capture', component: Station };
