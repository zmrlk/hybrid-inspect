<script lang="ts">
  import { useApp } from '../../app/context.svelte';
  import { PROTOTYPE_CASE_CODES } from '../../data/memory/seed/prototype';
  import { t } from '../../lib/i18n/index.svelte';
  import { Button, Card, ListRow, Text } from '../../ui';
  import { s } from './strings';

  const app = useApp();
  const sections = [
    { title: 'local', rows: [['nameplate', 'nameplateText', 'customers'], ['review', 'reviewText', 'check'], ['job', 'jobText', 'job'], ['log', 'logText', 'device/sanitize']] },
    { title: 'privacy', rows: [['approve', 'approveText', 'approve'], ['location', 'locationText', 'customers']] },
    { title: 'cloud', rows: [['manual', 'manualText', 'docs'], ['decision', 'decisionText', 'decision']] },
    { title: 'rules', rows: [['stop', 'stopText', 'decision'], ['badge', 'badgeText', 'check']] },
  ] as const;

  function openExample(event: MouseEvent) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const role = app.session.roles.find(role => role.side === 'technician');
    if (app.session.role.side !== 'technician' && role) app.session.setRole(role.id);
    event.preventDefault();
    const target = new URL((event.currentTarget as HTMLAnchorElement).href);
    const id = target.searchParams.get('case');
    if (id && id !== app.activeCaseId) app.openCase(id);
    location.hash = target.hash;
  }

  function exampleHref(screen: string, stop: boolean) {
    const url = new URL(location.href);
    if (screen !== 'job' && screen !== 'customers') {
      url.searchParams.set('case', stop ? PROTOTYPE_CASE_CODES.case_ip_0003 : PROTOTYPE_CASE_CODES.case_hp_0001);
    }
    url.hash = '/tech/' + screen;
    return url.href;
  }
</script>

<div class="guide">
  <header>
    <Text as="h1" variant="display">{t('route./how')}</Text>
    <Button variant="link" href="#/" size="touch" icon="back">{t('app.start')}</Button>
  </header>
  <div class="sections">
    {#each sections as section (section.title)}
      <section>
        <Text as="h2" variant="title">{s[section.title]}</Text>
        <Card padding="none">
          {#each section.rows as [label, copy, screen] (label)}
            <ListRow title={s[label]} meta={s[copy]} href={exampleHref(screen, label === 'stop')} onclick={openExample} />
          {/each}
        </Card>
      </section>
    {/each}
  </div>
</div>

<style>
  .guide, .sections, section { display: grid; gap: var(--rb-s-4); }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--rb-s-3); }
  .sections { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--rb-s-5); }
  section { align-content: start; }
  @media (max-width: 760px) { .sections { grid-template-columns: minmax(0, 1fr); } }
</style>
