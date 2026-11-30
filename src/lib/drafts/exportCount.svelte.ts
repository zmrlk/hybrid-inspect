import { SvelteMap } from 'svelte/reactivity';

/** Counts from the active queue monitor, also shown on Today and Profile. */
export const exportCount = new SvelteMap<string, number>();

export const exportScope = (sandbox: string, uid: string, technician: string | null) => JSON.stringify([sandbox, uid, technician]);
