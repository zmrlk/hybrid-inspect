<!--
  @component
  Stroke icon from the project set. Decorative by default; pass `label` when the icon is the
  only content of a control so assistive technology has a name.
-->
<script lang="ts">
  import { ICONS, type IconName } from './icons';

  let { name, size = 24, label }: { name: IconName; size?: 16 | 20 | 24 | 28; label?: string } = $props();
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  {@html ICONS[name]}
</svg>

<style>
  .icon { flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
</style>
