import type { ScreenRoute } from '../../../app/router';
import Placeholder from '../../../app/Placeholder.svelte';

export const route: ScreenRoute = { path: '/tech/customers', side: 'tech', title: 'Customers', slice: 'T12', permission: 'customer.local', component: Placeholder };
