<!--
  @component
  Surface for one independent block. `accent` draws a 4 px edge that carries meaning:
  `danger` for a hard stop, `info` for a request from the network or an AI answer.
  `padding="none"` is for cards made of rows (ListRow), which pad themselves.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = {
    padding?: 'none' | 'md' | 'lg';
    accent?: 'none' | 'danger' | 'info';
    label?: string;
    children: Snippet;
  };

  let { padding = 'md', accent = 'none', label, children }: Props = $props();
</script>

<section class="card pad-{padding} accent-{accent}" aria-label={label}>
  {@render children()}
</section>

<style>
  .card { background: var(--rb-surface); border-radius: var(--rb-r-md); box-shadow: var(--rb-sh-card); overflow: hidden; min-width: 0; }
  .pad-md { padding: var(--rb-s-4); }
  .pad-lg { padding: var(--rb-s-5); }
  .accent-danger { box-shadow: inset 4px 0 0 var(--rb-stop), var(--rb-sh-card); }
  .accent-info { box-shadow: inset 4px 0 0 var(--rb-ai), var(--rb-sh-card); }
</style>
