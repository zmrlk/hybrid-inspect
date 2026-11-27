<script lang="ts">
  import type { ServiceCard } from '../../lib/contracts';
  import CardForm from '../intake/CardForm.svelte';

  let { card = $bindable(), approved = $bindable() }: { card: ServiceCard; approved: boolean } = $props();
</script>

<div class="manual">
  <p class="label">Entered manually · no AI used</p>
  <p class="hint">The photo was not checked. Make sure it shows no names, faces or addresses before you approve.</p>
  <CardForm bind:card bind:approved blockedReason={null} emptyText="Not filled in" />
</div>

<style>
  .manual { display: grid; gap: 4px; }
  .hint { font: var(--t-small); color: var(--k-textMuted); margin-bottom: 12px; }
</style>
