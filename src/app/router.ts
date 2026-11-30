import Placeholder from './Placeholder.svelte';
import type { Component } from 'svelte';
import type { Permission } from './session.svelte';

export type Side = 'tech' | 'network' | 'public';

/** What every `src/screens/**\/route.ts` exports as `route`. */
export interface ScreenRoute {
  /** Hash path, e.g. `/tech/today`; opened as `#/tech/today`. */
  path: string;
  side: Side;
  title: string;
  /** Catalog slice that owns the screen (T1, N4, P1). */
  slice: string;
  /** Missing = every role may open the screen. */
  permission?: Permission;
  /** Receives `route` as a prop; screens that do not need it simply ignore it. */
  component: Component<any>;
}

type RouteModule = { route: ScreenRoute };

/** Throws on a duplicate path so a clash fails the build of the route table, not a click. */
export function buildRoutes(modules: Record<string, RouteModule>): Map<string, ScreenRoute> {
  const routes = new Map<string, ScreenRoute>();
  for (const [file, mod] of Object.entries(modules)) {
    const route = mod.route;
    if (!route?.path?.startsWith('/')) throw new Error(`${file}: route.path must start with "/"`);
    if (routes.has(route.path)) throw new Error(`${file}: duplicate route path ${route.path}`);
    routes.set(route.path, route);
  }
  return routes;
}

export const routes = buildRoutes(import.meta.glob<RouteModule>('/src/screens/**/route.ts', { eager: true }));

/** Implemented destinations for the shells. Direct links still resolve in the complete route table. */
export const menuRoutes = new Map([...routes].filter(([, route]) => route.component !== Placeholder));

/**
 * Only hashes starting with `#/` are routes. Any other hash (`#how-it-works`) is an in-page
 * anchor of the current screen and returns null so the router keeps that screen.
 */
export function pathFromHash(hash: string): string | null {
  if (hash === '' || hash === '#') return '/';
  if (!hash.startsWith('#/')) return null;
  const path = hash.slice(1).split('?')[0]!.replace(/\/+$/, '');
  return path === '' ? '/' : path;
}
