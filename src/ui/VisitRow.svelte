<script lang="ts">
  import ListRow from './ListRow.svelte';
  type Props = {
    time: string; tone?: 'neutral' | 'success' | 'stop' | 'attention';
    title: string; status: string; serial?: string; image?: string; href: string;
  };
  let { time, tone = 'neutral', title, status, serial, image, href }: Props = $props();
</script>

<ListRow {title} meta={serial ? status + ' · ' + serial : status} {href}>
  {#snippet leading()}<span class="stamp {tone}">{time}</span>{/snippet}
  {#snippet trailing()}{#if image}<img src={image} alt="" />{/if}{/snippet}
</ListRow>

<style>
  .stamp, img { width: var(--rb-s-7); height: var(--rb-visit-thumb-h); }
  .stamp { display: grid; place-items: center; border-radius: var(--rb-r-nav); font: var(--rb-t-caption); font-weight: 600; font-variant-numeric: tabular-nums; background: var(--rb-surface-strong); color: var(--rb-ink-muted); }
  .success { border-radius: var(--rb-r-pill); color: var(--rb-ok); background: var(--rb-ok-bg); }
  .attention { color: var(--rb-warn); background: var(--rb-warn-bg); }
  .stop { border-radius: var(--rb-r-md) var(--rb-r-md) var(--rb-r-md) var(--rb-s-1); color: var(--rb-stop); background: var(--rb-stop-bg); }
  img { display: block; object-fit: cover; border-radius: var(--rb-r-sm); }
</style>
