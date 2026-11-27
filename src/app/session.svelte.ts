import type { Permission, Role } from '../domain';
import { useApp } from './context.svelte';

export type { Permission };

/** Shorthands for the shells; new code reads `useApp().session` directly. */
export const activeRole = (): Role => useApp().session.role;
export const can = (permission: Permission | undefined): boolean => useApp().session.can(permission);
