import { en } from './en';
import { pl } from './pl';
import { plural } from './plural';

export type Locale = 'en' | 'pl';
export const LOCALES: readonly Locale[] = ['en', 'pl'];
export const STORAGE_KEY = 'redactbay.locale';

/** A message is plain text or a function of its values (counts, codes) that returns text. */
type Message = string | ((...args: never[]) => string);
type Messages = Record<string, Message>;
/** The Polish side must have every English key, with the same arguments. */
export type Translation<T extends Messages> = { [K in keyof T]: T[K] extends string ? string : T[K] };

export type MessageKey = keyof typeof en;
type Args<K extends MessageKey> = (typeof en)[K] extends (...args: infer A) => string ? A : [];

const dictionaries: Record<Locale, Translation<typeof en>> = { en, pl };

function stored(): Locale {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'pl' ? 'pl' : 'en';
  } catch {
    return 'en';
  }
}

const state = $state({ locale: stored() });
if (typeof document !== 'undefined') document.documentElement.lang = state.locale;

export function locale(): Locale {
  return state.locale;
}

/** Remembered on this device only; never synced. Blocked storage keeps the choice for the session. */
export function setLocale(next: Locale) {
  state.locale = next;
  document.documentElement.lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* Storage blocked: the session still switches. */ }
}

function render(message: Message, args: unknown[]): string {
  return typeof message === 'function' ? (message as (...a: unknown[]) => string)(...args) : message;
}

/** Shared interface text. Reactive: a template re-renders when the locale changes. */
export function t<K extends MessageKey>(key: K, ...args: Args<K>): string {
  return render(dictionaries[state.locale][key], args);
}

/** One date format across the app: "30 Nov 2026" / "30 lis 2026". A plain `YYYY-MM-DD` is a calendar day, never shifted by time zone. */
export function formatDate(value: string | Date): string {
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = typeof value === 'string' ? new Date(day ? value + 'T00:00:00Z' : value) : value;
  return new Intl.DateTimeFormat(state.locale === 'pl' ? 'pl-PL' : 'en-GB',
    { day: 'numeric', month: 'short', year: 'numeric', ...(day && { timeZone: 'UTC' }) }).format(date);
}

/** Plural form in the current locale; see `plural.ts` for the categories. */
export function tPlural(n: number, forms: { one: string; few?: string; many?: string; other: string }): string {
  return plural(n, forms, state.locale);
}

/** Route title in the current locale; routes added after the dictionary fall back to their own title. */
export function routeTitle(route: { path: string; title: string }): string {
  return lookup(`route.${route.path}`) ?? route.title;
}

/** Role name in the current locale; the domain keeps the English label as the fallback. */
export function roleLabel(role: { id: string; label: string }): string {
  return lookup(`role.${role.id}`) ?? role.label;
}

function lookup(key: string): string | null {
  const value = (dictionaries[state.locale] as Record<string, Message | undefined>)[key];
  return typeof value === 'string' ? value : null;
}

const RAW = Symbol('dictionaries');
export type ScreenStrings<T extends Messages> = T & { readonly [RAW]: { en: T; pl: Translation<T> } };

/**
 * Text owned by one screen, in its own `strings.ts`. Returns an object whose properties read the
 * current locale, so `s.title` in a template follows the switch without extra wiring.
 */
export function defineStrings<T extends Messages>(dictionaries: { en: T; pl: Translation<T> }): ScreenStrings<T> {
  const out = { [RAW]: dictionaries } as ScreenStrings<T>;
  for (const key of Object.keys(dictionaries.en)) {
    Object.defineProperty(out, key, { enumerable: true, get: () => dictionaries[state.locale][key] });
  }
  return out;
}

/** Raw dictionaries behind `defineStrings`, for the parity test; null for any other value. */
export function rawStrings(value: unknown): { en: Messages; pl: Messages } | null {
  return value && typeof value === 'object' && RAW in value ? (value as ScreenStrings<Messages>)[RAW] : null;
}

export const sharedDictionaries = dictionaries;
