<script lang="ts">
  import { Button } from '../../../ui';
  import type { Repository } from '../../../data/repository';
  import { VISIT_OUTCOMES, type Visit, type VisitOutcome } from '../../../domain';

  let { repository, visit, canSave }: { repository: Repository; visit: Visit; canSave: boolean } = $props();
  let selected = $state<VisitOutcome | null>(null);
  let saving = $state(false);
  let feedback = $state('');
  async function save() {
    if (!selected || saving || !canSave) return;
    saving = true;
    try {
      const current = await repository.get('visits', visit.id);
      if (!current || current.technicianId !== visit.technicianId || current.status !== 'on_site') {
        feedback = 'This visit is no longer open.';
        return;
      }
      await repository.put('visits', { ...current, outcome: selected });
      feedback = 'Visit outcome saved.';
      selected = null;
    } catch {
      feedback = 'The outcome could not be saved. Try again.';
    } finally { saving = false; }
  }
</script>

<div class="visit-outcome">
  <h2>Visit outcome</h2>
  {#if visit.outcome}<p>{visit.outcome.replaceAll('_', ' ')}</p>{/if}
  {#if visit.status === 'on_site' && canSave}
    <details><summary>Record outcome</summary>
      <fieldset><legend>What happened on site?</legend>
        {#each VISIT_OUTCOMES as outcome}
          <label><input type="radio" name="outcome" value={outcome} bind:group={selected} />{outcome.replaceAll('_', ' ')}</label>
        {/each}
      </fieldset>
      <Button size="touch" disabled={!selected || saving} onclick={save}>Save visit outcome</Button>
    </details>
  {/if}
  {#if feedback}<p role="status">{feedback}</p>{/if}
</div>
