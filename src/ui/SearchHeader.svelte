<script lang="ts">
  import Icon from './Icon.svelte';
  let { searchHref, profileHref, initials, label = 'Search serial or model' }: {
    searchHref: string; profileHref: string; initials: string; label?: string;
  } = $props();
</script>

<div class="search-header">
  <a class="search" href={searchHref}><Icon name="search" size={20} />{label}</a>
  <a class="profile" href={profileHref} aria-label={'Profile · ' + initials}>{initials}</a>
</div>

<style>
  .search-header { display: flex; align-items: center; gap: var(--rb-s-3); }
  a { display: flex; align-items: center; min-height: var(--rb-hit); border-radius: var(--rb-r-pill); text-decoration: none; }
  .search { flex: 1; gap: var(--rb-s-2); padding-inline: var(--rb-s-4); background: var(--rb-surface); color: var(--rb-ink-muted); font: var(--rb-t-body); }
  .profile { justify-content: center; min-width: var(--rb-hit); background: var(--rb-surface-strong); color: var(--rb-ink); font: var(--rb-t-caption); font-weight: 600; }
  a:active { opacity: .75; }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
</style>
