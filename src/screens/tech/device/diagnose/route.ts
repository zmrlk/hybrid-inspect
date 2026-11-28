import type { ScreenRoute } from '../../../../app/router';
import Station from '../Station.svelte';

export const route: ScreenRoute = { path: '/tech/device/diagnose', side: 'tech', title: 'Cloud Diagnosis', slice: 'DV4', permission: 'case.capture', component: Station };
