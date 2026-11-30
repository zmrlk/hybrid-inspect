# Interface dictionary (EN/PL)

English is the default and the contest language; Polish is a full second locale. The choice is stored on the device (`localStorage` key `redactbay.locale`) and switched with `<LanguageSwitch />`. Only interface text goes here: demo data, manufacturer quotes, pack content and model output stay as they are.

## Shared text: `t(key)`

`en.ts` holds every key; `pl.ts` is typed against it, so a missing Polish key fails `npm run check`. Keys are `<area>.<owner>.<name>`:

| Area | Owner | Example |
|---|---|---|
| `ui` | component in `src/ui` | `ui.sheet.close` |
| `shell` | `tech` or `network` shell | `shell.network.deniedTitle` |
| `route` | route path | `route./tech/today` (read through `routeTitle(route)`) |
| `role` | role id | `role.net_warranty` (read through `roleLabel(role)`) |
| `case.step` | case progress steps shared by screens | `case.step.leaves` |
| `app` | not-found and denied pages | `app.notFound` |
| `ai`, `language` | cross-cutting | `ai.source.on_device` |

A value with data is a function, so arguments are typed: `'ui.activeCase.active': (caseId: string, model: string) => ...`, called as `t('ui.activeCase.active', caseId, model)`.

## Screen text: `strings.ts` with `defineStrings`

Each screen keeps its own text next to it, so parallel screens never edit the same file:

```ts
// src/screens/tech/profile/strings.ts
import { defineStrings, tPlural } from '../../../lib/i18n/index.svelte';

export const strings = defineStrings({
  en: {
    title: 'Profile',
    daysLeft: (n: number) => `${n} d left`,
  },
  pl: {
    title: 'Profil',
    daysLeft: (n) => `${n} ${tPlural(n, { one: 'dzień', few: 'dni', many: 'dni', other: 'dnia' })} do końca`,
  },
});
```

In the component: `import { strings as s } from './strings';` then `{s.title}` and `{s.daysLeft(3)}`. Properties follow the current locale, so nothing else needs wiring. A screen that already has an English-only `strings.ts` wraps its object as `en` and adds `pl`; names stay the same.

Rules: one key per visible text (labels, `aria-label`, empty, loading and error states); key names in English camelCase describing the role of the text, not its words; values never contain record data; numbers, codes and part numbers are passed in as arguments, never translated; Polish written for a technician, not word for word.

## Tests

- `tests/unit/lib/i18n/dictionary.test.ts`: every dictionary (shared and every `defineStrings`) has the same keys in both languages, no empty Polish text and no Polish text identical to English outside a short recorded list.
- `dictionary.test.ts` also requires a `route.<path>` key for every `route.ts`: a new screen adds its title to `en.ts` and `pl.ts`.
- `tests/unit/lib/i18n/hardcoded.test.ts`: no literal text in `src/ui`, the shells or this folder; screens may not exceed their count in `hardcodedTextExceptions.ts`, which only goes down.
