# MOJE-570: UI dictionary EN/PL, acceptance cases

## User goals

1. A technician or network user switches the whole interface to Polish and back, on the device they use.
2. A juror who never touches the switch sees the interface in English, exactly as before.
3. A screen author adds text once, in both languages, and the build tells them when one is missing.

## Cases

| # | Input | Expected |
|---|---|---|
| 1 | First visit, nothing stored | English; `<html lang="en">` |
| 2 | Choose PL in Profile | Every dictionary text re-renders in Polish without reload; `<html lang="pl">` |
| 3 | Choose PL in the network shell | Same as 2; the same stored choice drives both roles |
| 4 | Reload after choosing PL | Polish |
| 5 | Stored value is garbage (`"de"`, `""`, JSON) | English, no error |
| 6 | Storage blocked (private mode, `localStorage` throws on read or write) | English on start; switching still works for the session |
| 7 | Key exists in EN but not in PL | `svelte-check` fails (type) and the unit test fails |
| 8 | PL value empty or whitespace | Unit test fails |
| 9 | PL value identical to EN | Unit test fails unless the key is in the recorded list of language-neutral values (brand, model names, units) |
| 10 | Message with a count (`n` = 0, 1, 2, 5, 12, 22, 112) | Polish plural form from `Intl.PluralRules('pl')` (`1 sprawa`, `2 sprawy`, `5 spraw`, `22 sprawy`); English `one`/`other` |
| 11 | Message with a value (`{model}`, case code, part number) | Value inserted unchanged; numbers and codes never translated or cut |
| 12 | New hard-coded text in `src/ui/**` or `src/screens/*/_shell/**` | Unit test fails |
| 13 | Hard-coded text count in an existing screen goes up | Unit test fails; going down is allowed (exception list only shrinks) |
| 14 | New screen not yet in the exception list (parallel PRs) | Not checked in stage 1; strict in stage 2 |
| 15 | Screen `strings.ts` with `defineStrings({ en, pl })` | Same parity checks as the shared dictionary |
| 16 | No network, no local model | No effect: the dictionary is bundled, nothing is fetched |
| 17 | Worst data: long Polish labels at 390 px (bottom bar, side nav, badges) | Wrap, never truncate; touch targets stay at least 56 px |

## Invariants

- Only interface text is translated. Demo data, manufacturer quotes, pack content and model output stay in their original language.
- The AI source badge still derives only from `AiRun.origin`; translation changes the words, not the source.
- One stored choice per device (`localStorage` key `redactbay.locale`), never sent to Firestore or the cloud.
- Default locale is English; no automatic switch from the browser language (contest rules require an English UI).
