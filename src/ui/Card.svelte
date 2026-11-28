<!--
  @component
  Surface for one independent block.
  - `tone="default"`: tonal grey surface on the white page.
  - `tone="inset"`: a page-coloured card inside a tonal panel.
  - `tone="dark"`: the current case as a dark card with the step track (boarding pass).
  - `tone="stop"`: a hard stop answer on the stop background.
  `accent` draws a 4 px edge that carries meaning: `danger` for a stop, `info` for a request
  from the network or an AI note. `padding="none"` is for cards made of rows (ListRow).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    tone?: 'default' | 'inset' | 'dark' | 'stop' | 'attention' | 'page';
    padding?: 'none' | 'md' | 'lg';
    accent?: 'none' | 'danger' | 'info';
    selected?: boolean;
    label?: string;
    children: Snippet;
  };

  let { tone = 'default', padding = 'md', accent = 'none', selected = false, label, children }: Props = $props();
</script>

<section class="card tone-{tone} pad-{padding} accent-{accent}" aria-label={label} aria-current={selected || undefined}>
  {@render children()}
</section>

<style>
  .card { font: var(--rb-t-body); background: var(--rb-surface); color: var(--rb-ink); border-radius: var(--rb-r-lg); overflow: hidden; min-width: 0; }
  .card[aria-current="true"] { outline: 1px solid var(--rb-ink); outline-offset: -1px; }
  .tone-page { background: var(--rb-bg); }
  .tone-inset { background: var(--rb-bg); border: 1px solid var(--rb-line); border-radius: var(--rb-r-md); }
  .tone-dark { background: var(--rb-card-dark); color: var(--rb-on-dark); box-shadow: var(--rb-sh-card); }
  .tone-attention { background: var(--rb-warn-bg); color: var(--rb-warn); box-shadow: inset var(--rb-s-1) 0 0 var(--rb-warn); }
  .tone-stop { background: var(--rb-stop-bg); }
  .pad-md { padding: var(--rb-s-4); }
  .pad-lg { padding: var(--rb-s-5); }
  .accent-danger { border-radius: var(--rb-r-sm); box-shadow: inset 4px 0 0 var(--rb-stop); }
  .accent-info { border-radius: var(--rb-r-sm); box-shadow: inset 4px 0 0 var(--rb-ai); }
</style>
