import type { ScreenRoute } from '../../../app/router';
import LegacyIntake from './LegacyIntake.svelte';

/** The pre-router intake flow; slices T3–T7 move it into their own screens. */
export const route: ScreenRoute = {
  path: '/tech/legacy-intake', side: 'tech', title: 'Intake (legacy)', slice: 'T3–T7', permission: 'case.capture', component: LegacyIntake,
};
