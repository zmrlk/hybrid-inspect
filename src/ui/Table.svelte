<!--
  @component
  Data table for the network panel. `columns` names the fields; `cell` renders one cell when a
  column needs more than text. Numeric columns align right with tabular figures; `nowrap`
  keeps identifiers such as case numbers and serials on one line, and any word with a digit
  never breaks inside. `selected`
  highlights the row whose record is open beside the list. Below 760 px the table scrolls
  inside its own box, never the page.
-->
<script lang="ts" generics="Row extends Record<string, unknown>">
  import type { Snippet } from 'svelte';
  import { unbreakableParts } from './unbreakable';

  type Column = { key: keyof Row & string; label: string; numeric?: boolean; nowrap?: boolean };
  type Props = {
    caption: string;
    columns: Column[];
    rows: Row[];
    rowKey: keyof Row & string;
    selected?: unknown;
    cell?: Snippet<[Row, Column]>;
    empty?: string;
  };

  let { caption, columns, rows, rowKey, selected, cell, empty = 'Nothing here yet.' }: Props = $props();
</script>

<!-- A table wider than the screen scrolls in this box; it takes focus so keyboard users can scroll it (WCAG 2.1.1). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="wrap" role="region" aria-label={caption} tabindex="0">
  <table>
    <caption>{caption}</caption>
    <thead>
      <tr>{#each columns as col (col.key)}<th scope="col" class:num={col.numeric}>{col.label}</th>{/each}</tr>
    </thead>
    <tbody>
      {#each rows as row (row[rowKey])}
        <tr class:sel={selected !== undefined && row[rowKey] === selected} aria-selected={selected !== undefined ? row[rowKey] === selected : undefined}>
          {#each columns as col (col.key)}
            <td class:num={col.numeric} class:nowrap={col.nowrap}>{#if cell}{@render cell(row, col)}{:else}{#each unbreakableParts(String(row[col.key] ?? '')) as part, i (i)}{#if part.keep}<span class="nowrap">{part.text}</span>{:else}{part.text}{/if}{/each}{/if}</td>
          {/each}
        </tr>
      {:else}
        <tr><td class="empty" colspan={columns.length}>{empty}</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .wrap:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .wrap { font: var(--rb-t-body); overflow-x: auto; background: var(--rb-surface); border-radius: var(--rb-r-md); box-shadow: var(--rb-sh-card); }
  table { width: 100%; min-width: 720px; border-collapse: collapse; }
  caption { text-align: left; padding: var(--rb-s-4) var(--rb-s-4) var(--rb-s-2); font: var(--rb-t-lead); }
  th { text-align: left; padding: var(--rb-s-2) var(--rb-s-3); font: var(--rb-t-caption); color: var(--rb-ink-muted); background: var(--rb-surface); border-bottom: 1px solid var(--rb-line-subtle); white-space: nowrap; }
  td { padding: var(--rb-s-3); border-bottom: 1px solid var(--rb-line-subtle); font: var(--rb-t-body); vertical-align: top; overflow-wrap: break-word; }
  tr:last-child td { border-bottom: 0; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .nowrap { white-space: nowrap; }
  .sel td { background: var(--rb-surface-strong); }
  .sel td:first-child { box-shadow: inset 3px 0 0 var(--rb-ink); }
  .empty { color: var(--rb-ink-muted); text-align: center; padding: var(--rb-s-6); }
</style>
