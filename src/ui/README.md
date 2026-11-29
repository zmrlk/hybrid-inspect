# UI layer (`src/ui`)

Components every screen builds from. Screens import from `src/ui/index.ts` only and never set colours, sizes or spacing themselves, so the look can change in one place.

## What lives where

| File | Role |
|---|---|
| `src/ui/tokens.css` | All raw values as `--rb-*` variables: colour (light and dark), type, spacing, radius, shadow, motion, target size. Based on the approved Gemini prototype at `07964bc`. |
| `src/ui/*.svelte` | Components. They read `--rb-*` variables only; no hex, no pixel sizes outside the 4 px grid. |
| `src/ui/index.ts` | Public API. The names exported here are the contract with screens. |
| `src/screens/public/ui-catalog/` | Catalog at `#/public/ui-catalog`: technician and network examples, decision controls, privacy and offline states. |

## Components

| Component | Use | Key props |
|---|---|---|
| `Button` | Actions. At most one `primary` per screen; unwanted actions are `link`. | `variant` primary · secondary · destructive · link · quiet · caption, `size` pointer · touch, `block`, `disabled`, `href`, `icon` |
| `Card` | One independent block: `tone` default (tonal grey), `inset` (page background inside a tonal panel), `dark` (current case with the step track), `stop` (hard stop answer); `accent` marks a network request or AI note. | `tone`, `padding`, `accent`, `label` |
| `ListRow` | Row with leading slot, title, meta, trailing slot; `compact` removes dividers and fits a static result in 32 px. With `lines={2}`, descriptive text is limited to two lines. Text containing digits always wraps in full. | `title`, `meta`, `href`, `lines`, snippets `leading`, `trailing`, `below` |
| `Field` | Labelled input or content-sized textarea with hint and announced error; `search` gives the pill search box. With `inline` the label and value share a frame. The optional `trailing` snippet sits beside the value. | `label`, `value` (bindable), `hint`, `error`, `multiline`, `mono`, `search`, `icon`, `inline`, snippet `trailing` |
| `Badge` | State with words (`solid` for “On phone”), or AI source. With `origin` the text comes only from `sourceLabel(origin)`, i.e. the SDK `inferenceSource`. | `mono`, `tone` or `origin` + `detail` |
| `Text` | Semantic text with token typography. Eyebrows use muted uppercase captions. | `as`, `variant`, `tone`, `mono`, `children` |
| `Photo` | Responsive image frame for mask overlays. Numeric width uses pixels. Stage uses the XL radius. | `src`, `alt`, `width`, `stage`, optional `children` |
| `FilePicker` | Button opens the local picker and returns one file. | `accept`, `label`, `inputLabel`, `disabled`, `onpick(file)` |
| `Stepper` | Case steps as dots on a line (boarding pass) with `aria-current="step"`; `stop` colours the current step. | `steps`, `tone` light · dark, `stop` |
| `Banner` | Screen state: `offline`, `no-model`, `attention`, `stop` (alert), `info`. | `kind`, `title`, snippet `action` |
| `Sheet` | Modal on native `<dialog>`; bottom on phones, right on desktop. | `open` (bindable), `title`, snippet `footer` |
| `EmptyState` | One sentence, one action, a real device photo. | `title`, `image`, snippet `action` |
| `Table` | Network panel lists; numeric columns right-aligned, scrolls inside its own box. | `caption`, `columns`, `rows`, `rowKey`, `selected`, snippet `cell` |
| `Tabs` | Sections inside a record (Documentation, Steps, Messages, Device); arrow keys move between tabs. | `label`, `tabs`, `active` (bindable), snippet `panel` |
| `SideNav` | Dark desktop menu. | `brand`, `label`, `items` |
| `BottomBar` | Phone tabs around a large Capture; Capture is optional for roles without capture rights. Set an item’s `badge` to its unread count; zero hides the badge. | `label`, `items`, `capture` (`href`, `label`, `current`) |
| `Redacted` | Ink bar for data that stays on the device; always labelled. | `label`, `width` |
| `Icon` | One stroke icon set on a 24 px grid. | `name`, `size`, `label` |

## Prototype components

| Component | Props |
|---|---|
| `ActiveCaseBar` | `caseId, model, href, label?`. The whole strip resumes the case. Supply a short model name and an optional accessible link name. |
| `CaseCard` | `caseId, time, model, serial, symptom?, steps, tone?, next?, href?`. Each step has a label, state and optional destination. Tones are success, attention and stop. |
| `VisitRow` | `time, title, status, serial?, image?, href, tone?`. Neutral, success, attention and stop each have a time shape. |
| `SearchHeader` | `searchHref, profileHref, initials, label?`. The search and profile destinations are independent links. |
| `VerdictCard` | `tone, label, code?, title, detail?`. Tones are success, attention and stop. |
| `CitationCard` | `title, page, quote, href?`. Supply the document URL including its page fragment. |
| `CheckItem` | `label, detail?, checked, number?, disabled?, onchange(checked)`. An optional second line describes the checkbox. The caller owns the check state. |
| `LockedSteps` | `label?, locked, progress?, children`. The fieldset disables nested controls while locked. |
| `SegmentedControl` | `label, options, value, onchange?`. Options have a value and label. The selected value is bindable. |
| `SavedViews` | `label, items, value, onchange?`. Each item has a value, label and count. |
| `Timeline` | `events` in display order, each with id, initials, title, time and optional detail, avatar and emphasis. |
| `MaskOverlay` | `label, box, imageWidth, imageHeight`. Place inside a positioned wrapper fitted to the whole image. Use source pixels for all dimensions. This is a preview. Use the redaction pipeline for exported pixels. |
| `Table` compact mode | Add `compact, hideCaption, onselect(row)` to the existing table props. The first cell contains the keyboard selection button. Compact records stack on phones. |

## Path components (MOJE-571)

Level of Karol's component reference (MOJE-569). All new props are optional; existing screens render as before.

| Nr | Component | Props |
|---|---|---|
| K1 | `CaseCard` actions | `actions?: [Action] \| [Action, Action]`, Action = `{label, icon?, href?, onclick?}`. White pill buttons on the dark card, above the whole-card link. |
| K2 | `ShortcutTiles` | `label, items: {label, icon, href?, onclick?, count?, disabled?}[]`. Up to four per row; five and six split into two even rows. |
| K4 | `StatTiles` | `label, items: {label, value: string \| null, icon, tone?, detail?}[]`. `value` is caller-formatted text; `null` shows "No data", never zero. |
| K9 | `StickyAction` | `label, icon?, href?, onclick?, disabled?, type?, note?, secondary?, nav? = true`. The single primary action, stuck above the phone navigation. |
| K10 | `BottomBar` floating | `variant?: 'bar' \| 'floating'`. Floating is a dark pill; inside `TechnicianFrame` the dock band becomes transparent. |
| K3 | `StepTimeline` | `label, items: {id, title, eyebrow?, state: 'done' \| 'running' \| 'waiting' \| 'stop', time?, date?}[]`. Mark and word per state; time replaces the word on the right. |
| K6 | `ConfidenceBar` | `label, value: number \| null, detail?`. `value` is a measured ratio 0–1; anything else shows "Not measured" and no bar. |
| K7 | `OptionList` | `label, options: {value, title, detail?, metric?, metricDetail?, metricTone?, tags?, best?}[], value (bindable), onchange?, bestLabel? = 'Best'`. Radio group of cards. |
| K8 | `ChangeSummary` | `title? = 'What changes', before?, after?, rows?: {label, value, tone?}[]`. Before and after pair with an arrow, then rows. |
| K5 | `CompareChart` | `label, points: {label, predicted, actual}[], unit?, series?`. Paired bars, legend and a data table for screen readers; empty shows "No data yet". |

## Rules the components enforce

- Touch targets are `--rb-hit` (56 px) on phones; pointer targets `--rb-hit-pointer`.
- Colour only with meaning and always with words: stop, warning, ok, AI. Everything else is ink and paper.
- Focus is visible on every control; press feedback happens on press (`:active`), not on release.
- `prefers-reduced-motion` removes movement; feedback stays.
- Long names wrap; numbers use tabular figures and are never cut.

## Changing the look or the implementation

1. **Look only** (colours, font, sizes, radius, shadow): edit `src/ui/tokens.css`. Screens and components stay as they are. Check `#/public/ui-catalog` at 390 and 1440 px, light and dark.
2. **One component looks wrong**: fix it in its `src/ui/*.svelte` file, never with overrides in a screen.
3. **Swap the implementation** (for example a mobile component library): keep the names and props exported from `src/ui/index.ts` and re-implement the component file on top of the library. A library that needs a new dependency goes through the integrator first. Screens do not change because they only see this API.
4. **New component**: add it here, export it from `index.ts`, show every state in the catalog.
