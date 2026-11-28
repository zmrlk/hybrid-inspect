import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
// Playwright cannot run `import.meta.glob`, so the route table is read from the same files the router loads.
export const screens = readdirSync('src/screens', { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('route.ts'))
  .map((f) => {
    const src = readFileSync(join('src/screens', f), 'utf8');
    const field = (name: string) => src.match(new RegExp(`${name}: '([^']+)'`))![1];
    return { path: field('path'), side: field('side'), title: field('title'), placeholder: /component:\s*Placeholder\b/.test(src) };
  })
  .filter((s) => s.path !== '/tech/legacy-intake');

export function implementedTitles(side: 'tech' | 'network', paths: string[]) {
  return paths.flatMap(path => screens.filter(screen => screen.path === '/' + side + '/' + path && !screen.placeholder).map(screen => screen.title));
}
