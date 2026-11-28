<script lang="ts">
  let { src, alt, compact = false }: { src: string; alt: string; compact?: boolean } = $props();
</script>

<img {src} {alt} class:compact />

<style>
  img { display: block; flex: none; width: var(--rb-s-7); height: var(--rb-visit-thumb-h); object-fit: cover; border-radius: var(--rb-r-sm); }
  .compact { width: var(--rb-hit-pointer); height: var(--rb-s-6); }
</style>
