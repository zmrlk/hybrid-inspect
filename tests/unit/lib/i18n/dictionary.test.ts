import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../../src/lib/i18n/en';
import { pl } from '../../../../src/lib/i18n/pl';
import { plural } from '../../../../src/lib/i18n/plural';

/** Values that read the same in both languages: brand, language codes, a word Polish borrows. */
const SAME_IN_BOTH = new Set(['language.en', 'language.pl', 'route./', 'role.net_admin', 'ui.caseCard.stop', 'shell.network.menu', 'app.start']);

type Dictionary = Record<string, string | ((...args: unknown[]) => string)>;
const sample = (value: Dictionary[string]) => (typeof value === 'function' ? value(2, 2, 2) : value);

/** Every `defineStrings()` dictionary of a screen, next to the shared one. */
const screenStrings = import.meta.glob('/src/**/strings.ts', { eager: true });

async function dictionaries() {
  const { rawStrings } = await import('../../../../src/lib/i18n/index.svelte');
  const owned = Object.entries(screenStrings).flatMap(([file, mod]) =>
    Object.entries(mod as Record<string, unknown>).flatMap(([name, value]) => {
      const raw = rawStrings(value);
      return raw ? [[`${file}#${name}`, raw] as const] : [];
    }));
  return [['shared', { en, pl }] as const, ...owned] as [string, { en: Dictionary; pl: Dictionary }][];
}

describe('dictionary', () => {
  it('has a Polish text for every English key and nothing extra', async () => {
    for (const [owner, d] of await dictionaries()) {
      expect(Object.keys(d.pl).sort(), owner).toEqual(Object.keys(d.en).sort());
    }
  });

  it('has no empty or untranslated Polish text', async () => {
    for (const [owner, d] of await dictionaries()) {
      for (const key of Object.keys(d.en)) {
        const text = sample(d.pl[key]);
        expect(text.trim(), `${owner} ${key}`).not.toBe('');
        if (owner !== 'shared' || !SAME_IN_BOTH.has(key)) expect(text, `${owner} ${key} reads like English`).not.toBe(sample(d.en[key]));
      }
    }
  });

  it('picks the Polish plural form', () => {
    const forms = { one: 'sprawa', few: 'sprawy', many: 'spraw', other: 'sprawy' };
    expect([0, 1, 2, 5, 12, 22, 112].map((n) => `${n} ${plural(n, forms, 'pl')}`))
      .toEqual(['0 spraw', '1 sprawa', '2 sprawy', '5 spraw', '12 spraw', '22 sprawy', '112 spraw']);
    expect(pl['ai.bytes'](1)).toBe('1 bajt');
    expect(pl['ai.bytes'](24)).toBe('24 bajty');
    expect(en['ai.bytes'](1)).toBe('1 byte');
  });

  it('inserts values unchanged', () => {
    expect(pl['ui.activeCase.active']('RB-0412', 'AW9-25 Halvorn')).toBe('W toku · RB-0412 · AW9-25 Halvorn');
  });
});

describe('locale', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('starts in English when nothing or garbage is stored', async () => {
    for (const value of [null, 'de', '', '{"locale":"pl"}']) {
      vi.resetModules();
      if (value === null) localStorage.clear(); else localStorage.setItem('redactbay.locale', value);
      const i18n = await import('../../../../src/lib/i18n/index.svelte');
      expect(i18n.locale(), String(value)).toBe('en');
      expect(i18n.t('ui.sheet.close')).toBe('Close');
      expect(document.documentElement.lang).toBe('en');
    }
  });

  it('switches, remembers the choice and follows it in screen strings', async () => {
    const i18n = await import('../../../../src/lib/i18n/index.svelte');
    const s = i18n.defineStrings({ en: { title: 'Profile', left: (n: number) => `${n} d left` }, pl: { title: 'Profil', left: (n) => `zostało ${n} dni` } });
    i18n.setLocale('pl');
    expect([i18n.t('ui.sheet.close'), s.title, s.left(3), document.documentElement.lang]).toEqual(['Zamknij', 'Profil', 'zostało 3 dni', 'pl']);
    expect(localStorage.getItem('redactbay.locale')).toBe('pl');
    vi.resetModules();
    expect((await import('../../../../src/lib/i18n/index.svelte')).locale()).toBe('pl');
  });

  it('works for the session when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const i18n = await import('../../../../src/lib/i18n/index.svelte');
    expect(i18n.locale()).toBe('en');
    i18n.setLocale('pl');
    expect(i18n.t('ui.sheet.close')).toBe('Zamknij');
  });

  it('translates route titles and role names, keeping unknown ones as written', async () => {
    const i18n = await import('../../../../src/lib/i18n/index.svelte');
    i18n.setLocale('pl');
    expect(i18n.routeTitle({ path: '/tech/today', title: 'Today' })).toBe('Dziś');
    expect(i18n.routeTitle({ path: '/tech/new-screen', title: 'New screen' })).toBe('New screen');
    expect(i18n.roleLabel({ id: 'net_warranty', label: 'Warranty officer' })).toBe('Specjalista ds. gwarancji');
  });
});

describe('route titles', () => {
  it('has a dictionary key for every screen route', async () => {
    const { en: shared } = await import('../../../../src/lib/i18n/en');
    const routes = import.meta.glob<{ route: { path: string } }>('/src/screens/**/route.ts', { eager: true });
    const missing = Object.values(routes).map(({ route }) => `route.${route.path}`).filter((key) => !(key in shared));
    expect(missing, 'Add the route title to src/lib/i18n/en.ts and pl.ts.').toEqual([]);
  });
});
