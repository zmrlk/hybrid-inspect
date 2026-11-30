<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  type Props = { caseId: string; model: string; href: string; label?: string };
  let { caseId, model, href, label }: Props = $props();
</script>

<a {href} aria-label={label}>
  <span>{t('ui.activeCase.active', caseId, model)}</span>
  <span class="resume">{t('ui.activeCase.resume')}</span>
</a>

<style>
  a {
    display: flex;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: 100%;
    min-height: var(--rb-hit);
    gap: var(--rb-s-3);
    padding: var(--rb-s-3) var(--rb-s-4);
    border-radius: var(--rb-r-md);
    background: var(--rb-card-dark);
    color: var(--rb-on-dark);
    font: var(--rb-t-caption);
    font-weight: 600;
    overflow-wrap: anywhere;
    text-decoration: none;
    transition: background-color var(--rb-dur-fast) var(--rb-ease);
  }
  a:active { background: var(--rb-line-dark); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .resume { white-space: nowrap; text-decoration: underline; }
</style>
