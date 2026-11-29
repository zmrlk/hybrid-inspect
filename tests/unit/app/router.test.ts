import Placeholder from '../../../src/app/Placeholder.svelte';
import { describe, expect, it } from 'vitest';
import { buildRoutes, menuRoutes, pathFromHash, routes } from '../../../src/app/router';
import { DEFAULT_ROLES } from '../../../src/domain';

const stub = (path: string) => ({ route: { path, side: 'tech' as const, title: 't', slice: 'X', component: (() => {}) as never } });

describe('router', () => {
  it('finds every screen folder with a route.ts', () => {
    expect(routes.size).toBeGreaterThanOrEqual(26);
    for (const path of ['/', '/how', '/tech/today', '/tech/device', '/network/queue', '/network/admin']) {
      expect(routes.has(path), path).toBe(true);
    }
  });

  it('offers every implemented route and keeps placeholders accessible by direct address', () => {
    for (const [path, route] of routes) {
      expect(menuRoutes.has(path), path).toBe(route.component !== Placeholder);
    }
    expect(menuRoutes.get('/network/queue')).toBe(routes.get('/network/queue'));
  });

  it('rejects duplicate and relative paths', () => {
    expect(() => buildRoutes({ a: stub('/x'), b: stub('/x') })).toThrow(/duplicate route path \/x/);
    expect(() => buildRoutes({ a: stub('x') })).toThrow(/must start with/);
  });

  it('keeps the screen folder and the path in sync', () => {
    const modules = import.meta.glob<{ route: { path: string } }>('/src/screens/**/route.ts', { eager: true });
    for (const [file, mod] of Object.entries(modules)) {
      const folder = file.replace('/src/screens', '').replace(/\/route\.ts$/, '');
      expect(mod.route.path, file).toBe(folder === '/start' ? '/' : folder);
    }
  });

  it('every permission a screen needs is granted to at least one demo role', () => {
    for (const route of routes.values()) {
      if (route.permission) expect(DEFAULT_ROLES.some((r) => r.permissions.includes(route.permission!)), route.path).toBe(true);
    }
  });

  it('treats only #/ hashes as routes', () => {
    expect(pathFromHash('')).toBe('/');
    expect(pathFromHash('#/tech/today/')).toBe('/tech/today');
    expect(pathFromHash('#how-it-works')).toBeNull();
    expect(pathFromHash('#/network/library?pack=p1&model=AW-9')).toBe('/network/library');
    expect(pathFromHash('#/network/dispatch/?new=1')).toBe('/network/dispatch');
  });
});
