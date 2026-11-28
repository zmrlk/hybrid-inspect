import type { IconName } from './icons';

export type StepState = 'done' | 'current' | 'todo';
export type NavItem = { href: string; label: string; icon: IconName; count?: number; current?: boolean };
export type TabItem = NavItem & { badge?: number };
