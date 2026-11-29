<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  let { searchHref, profileHref, initials, label }: {
    searchHref: string; profileHref: string; initials: string; label?: string;
  } = $props();
</script>

<div class="search-header">
  <a class="search" href={searchHref}><Icon name="search" size={20} />{label ?? t('ui.searchHeader.label')}</a>
  <a class="profile" href={profileHref} aria-label={t('ui.searchHeader.profile', initials)}><Avatar {initials} size="lg" /></a>
</div>

<style>
  .search-header { display: flex; align-items: center; gap: var(--rb-s-3); }
  a { display: flex; align-items: center; min-height: var(--rb-hit); border-radius: var(--rb-r-pill); text-decoration: none; }
  .search { flex: 1; gap: var(--rb-s-2); padding-inline: var(--rb-s-4); background: var(--rb-surface); color: var(--rb-ink-muted); font: var(--rb-t-body); }
  .profile { justify-content: center; min-width: var(--rb-hit); }
  a:active { opacity: .75; }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
</style>
