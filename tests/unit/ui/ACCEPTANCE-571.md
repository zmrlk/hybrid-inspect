# MOJE-571 acceptance: components K1–K10

Source: MOJE-571, map `docs/ux/MAPA-SCIEZEK.md` §5 (branch `MOJE-569-mapa-sciezek`), Karol's component reference
`produkt/wzorce/MOJE-569-wzorzec-komponentow-20261129.jpg`. Level of the reference, look from `src/ui/tokens.css`.

## User goals

- G1 The technician sees the current case and reaches its two next actions with one tap (K1).
- G2 The technician starts common work (New job, Add customer, Manual, Ask network) from shortcut tiles (K2).
- G3 The technician and the network read key counts at a glance (visits, unpaid, devices, amount) (K4).
- G4 The one primary action of a screen is always reachable at the bottom, above the navigation (K9).
- G5 The technician switches sections from a floating bar that leaves the content visible (K10).
- G6 The technician sees which local AI step is done, running or waiting, with times (K3).
- G7 The technician sees how sure a check is, only from a measured number (K6).
- G8 The technician picks one of several options and sees which is best and why (K7).
- G9 Before saving or sending, the user sees what changes, before and after (K8).
- G10 The network compares predicted and actual values over days (K5).

## Cases

| # | Component | Input | Expected |
|---|---|---|---|
| 1 | K1 CaseCard | no `actions` | renders exactly as before (existing screens unchanged) |
| 2 | K1 | two actions, one href and one onclick | two buttons on the dark card, both reachable by keyboard and above the whole-card link |
| 3 | K1 | more than two actions | type allows at most two; only two render |
| 4 | K1 | long model, 28-char serial, long action labels at 320 px | everything wraps, nothing cut, no horizontal scroll |
| 5 | K2 ShortcutTiles | 4 items | one row of four tiles from 390 px up |
| 6 | K2 | 2, 3, 5, 6 items | tiles fill rows without empty holes larger than one tile |
| 7 | K2 | long label ("Ask service network") | wraps on two lines, tile height stays equal across the row |
| 8 | K2 | item with `count` 0 / 3 / 128 | 0 hides the count, numbers never cut, accessible name includes the count |
| 9 | K2 | disabled item | not focusable as link, visually disabled, still named |
| 10 | K4 StatTiles | value `null` | shows "No data", never 0 |
| 11 | K4 | value "12,480.00 EUR" at 320 px | the number is not cut nor broken; tile grows |
| 12 | K4 | tone stop / attention / success | colour with the label word, not colour alone |
| 13 | K4 | 1, 2, 3, 4 items | two columns on phone, up to four on desktop |
| 14 | K9 StickyAction | default | one primary touch button stuck to the bottom above the phone navigation |
| 15 | K9 | `disabled` | button disabled, note still visible |
| 16 | K9 | `secondary` | secondary is a link, never a second primary |
| 17 | K9 | `nav={false}` | sticks to the very bottom (screens without navigation) |
| 18 | K10 BottomBar | no `variant` | renders exactly as before |
| 19 | K10 | `variant="floating"` | dark pill with inset margins, Capture stays in the middle, current tab readable, badges visible |
| 20 | K10 | floating inside TechnicianFrame | dock band becomes transparent; content scrolls under the pill and keeps bottom padding |
| 21 | K3 StepTimeline | states done / running / waiting / stop | each state has its own mark and a word; running has `aria-current="step"` |
| 22 | K3 | item with time and date | time on the right, date under it; without time the status word is shown |
| 23 | K3 | empty list | renders nothing visible and no empty list element |
| 24 | K6 ConfidenceBar | value 0.92 | "92%" and a meter with aria-valuenow 92 |
| 25 | K6 | value `null`, NaN, -0.1, 1.2 | "Not measured", no bar, no invented number |
| 26 | K6 | value 0 and 1 | "0%" and "100%" (real measured edges) |
| 27 | K7 OptionList | three options, one `best` | radio group, best option labelled "Best", selection bindable and announced |
| 28 | K7 | arrow keys | move the selection like native radios |
| 29 | K7 | no option `best` | no best label anywhere |
| 30 | K7 | long title, metric "+1,240.00 EUR", 4 tags at 320 px | wraps, metric not cut |
| 31 | K8 ChangeSummary | before and after | two values with an arrow; screen readers hear "before … after …" |
| 32 | K8 | rows only (no before/after) | list of label and value rows |
| 33 | K8 | row tone stop / attention / success | coloured value with its words |
| 34 | K5 CompareChart | 14 points | paired bars, legend, sparse axis labels, data table for screen readers |
| 35 | K5 | null values in some points | missing bar for that value, table says "No data" |
| 36 | K5 | empty points | "No data yet" sentence, no empty chart |
| 37 | K5 | all values 0 | bars at zero height, no division by zero |
| 38 | all | dark mode | every component readable, tokens only |
| 39 | all | reduced motion | no movement, feedback stays |
| 40 | all | 390 and 1440 px in the catalog | axe without violations, no horizontal page scroll |
| 41 | all | screen style test | exceptions list unchanged (no new screen violations) |

## Invariants

- Components use only `--rb-*` tokens; no raw colours outside `tokens.css`.
- Numbers use tabular figures and are never cut or broken.
- Colour always comes with a word.
- Touch targets are at least `--rb-hit` on phones.
- Press feedback on `:active`; focus visible on every control.
- Existing props keep their meaning; new props are optional.
- No AI value is invented: K6 and K5 show only the numbers they are given.
