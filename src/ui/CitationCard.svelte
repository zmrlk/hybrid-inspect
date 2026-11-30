<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n/index.svelte';
  let { title, page, quote, href }: { title: string; page: number | string; quote: string; href?: string } = $props();
</script>

{#snippet reference()}
  <span><Icon name="doc" size={16} /> {title}</span><span class="page">{t('ui.citation.page', page)}</span>
{/snippet}
<figure>
  <figcaption>
    {#if href}<a {href}>{@render reference()}</a>{:else}<div>{@render reference()}</div>{/if}
  </figcaption>
  <blockquote>“{quote}”</blockquote>
</figure>

<style>
  figure { margin: 0; padding: var(--rb-s-4); border-radius: var(--rb-r-lg); color: var(--rb-ink); background: var(--rb-surface); }
  figcaption div, a { display: flex; justify-content: space-between; align-items: center; gap: var(--rb-s-3); font: var(--rb-t-caption); color: var(--rb-ink-muted); }
  figcaption span { display: inline-flex; align-items: center; gap: var(--rb-s-2); }
  .page { white-space: nowrap; }
  blockquote { border-left: 3px solid var(--rb-ink); padding-left: var(--rb-s-3); margin: var(--rb-s-2) 0 0; font: var(--rb-t-body); }
  a { min-height: var(--rb-hit-pointer); }
  a:active { color: var(--rb-ink); }
  a:focus-visible { outline: 2px solid var(--rb-focus); }
</style>
