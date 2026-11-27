# UI layer (`src/ui`)

Components every screen builds from. Screens import from `src/ui/index.ts` only and never set colours, sizes or spacing themselves, so the look can change in one place.

## What lives where

| File | Role |
|---|---|
| `src/ui/tokens.css` | All raw values as `--rb-*` variables: colour (light and dark), type, spacing, radius, shadow, motion, target size. Owned by the look slice (MOJE-231). |
| `src/ui/*.svelte` | Components. They read `--rb-*` variables only; no hex, no pixel sizes outside the 4 px grid. |
| `src/ui/index.ts` | Public API. The names exported here are the contract with screens. |
| `src/screens/public/ui-catalog/` | Catalog at `#/public/ui-catalog`: every component in every state, worst-case data, two example screens. |

## Components

| Component | Use | Key props |
|---|---|---|
| `Button` | Actions. At most one `primary` per screen; unwanted actions are `link`. | `variant` primary · secondary · destructive · link, `size` pointer · touch, `block`, `disabled`, `href`, `icon` |
| `Card` | One independent block. `accent` carries meaning: `danger` hard stop, `info` request or AI answer. | `padding`, `accent`, `label` |
| `ListRow` | Row with leading slot, title, meta, trailing slot; whole row is the target when it has `href` or `onclick`. | `title`, `meta`, `href`, snippets `leading`, `trailing`, `below` |
| `Field` | Labelled input or textarea with hint and announced error. | `label`, `value` (bindable), `hint`, `error`, `multiline`, `mono` |
| `Badge` | State with words, or AI source. With `origin` the text comes only from `sourceLabel(origin)`, i.e. the SDK `inferenceSource`. | `tone` or `origin` + `detail` |
| `Stepper` | Case steps as a segmented bar with `aria-current="step"`. | `steps`, `labels` |
| `Banner` | Screen state: `offline`, `no-model`, `attention`, `stop` (alert), `info`. | `kind`, `title`, snippet `action` |
| `Sheet` | Modal on native `<dialog>`; bottom on phones, right on desktop. | `open` (bindable), `title`, snippet `footer` |
| `EmptyState` | One sentence, one action, a real device photo. | `title`, `image`, snippet `action` |
| `Table` | Network panel lists; numeric columns right-aligned, scrolls inside its own box. | `caption`, `columns`, `rows`, `rowKey`, `selected`, snippet `cell` |
| `SideNav` | Dark desktop menu. | `brand`, `label`, `items` |
| `BottomBar` | Phone tabs around a large Capture. | `label`, `items`, `capture` |
| `Redacted` | Ink bar for data that stays on the device; always labelled. | `label`, `width` |
| `Icon` | One stroke icon set on a 24 px grid. | `name`, `size`, `label` |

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
