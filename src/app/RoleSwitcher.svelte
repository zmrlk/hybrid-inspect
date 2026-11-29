<script lang="ts">
  import { useApp } from './context.svelte';
  import { roleLabel, t } from '../lib/i18n/index.svelte';

  const { session } = useApp();
</script>

<details class="roles">
  <summary>{t('role.current', roleLabel(session.role))}</summary>
  <fieldset>
    <legend>{t('role.switcher')}</legend>
    {#each session.roles as role (role.id)}
      <label>
        <input type="radio" name="demo-role" value={role.id} checked={session.role.id === role.id} onchange={() => session.setRole(role.id)} />
        {roleLabel(role)} <span class="side">{t(`role.side.${role.side}`)}</span>
      </label>
    {/each}
  </fieldset>
</details>

<style>
  .roles { position: relative; font: var(--t-ui); }
  summary { display: flex; align-items: center; min-height: var(--hit); cursor: pointer; }
  summary:active { color: var(--k-textMuted); }
  summary:focus-visible, input:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
  fieldset {
    position: absolute; right: 0; z-index: 300; min-width: 240px; margin: 0; padding: 8px 16px;
    border: 1px solid var(--k-line); border-radius: 12px; background: var(--k-surface); box-shadow: var(--s-control);
  }
  legend { padding: 0; font: var(--t-small); color: var(--k-textMuted); }
  label { display: flex; align-items: center; gap: 8px; min-height: var(--hit); }
  .side { margin-left: auto; font: var(--t-small); color: var(--k-textMuted); }
  @media (prefers-reduced-motion: reduce) { * { transition: none; } }
</style>
