<script lang="ts">
  let { initials, size = 'sm', src, emphasis = false }: {
    initials: string; size?: 'sm' | 'lg'; src?: string; emphasis?: boolean;
  } = $props();
</script>

<span class="avatar" class:large={size === 'lg'} class:emphasis>
  {#if src}<img {src} alt={initials} />{:else}{initials}{/if}
</span>

<style>
  .avatar { display: inline-grid; flex: none; place-items: center; width: var(--rb-s-6); height: var(--rb-s-6); overflow: hidden; border-radius: var(--rb-r-pill); background: var(--rb-surface-strong); color: var(--rb-ink); font: var(--rb-t-caption); font-weight: 600; }
  .large { width: var(--rb-hit); height: var(--rb-hit); }
  .emphasis { color: var(--rb-bg); background: var(--rb-ink); }
  img { width: 100%; height: 100%; object-fit: cover; }
</style>
