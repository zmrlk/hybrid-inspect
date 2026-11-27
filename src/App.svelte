<script lang="ts">
  import type { InspectionGateway, LocalModelStatus } from './lib/contracts';
  import { FixtureGateway } from './lib/gateway/fixture';
  import Intake from './features/intake/Intake.svelte';

  // The real Firebase gateway replaces this once it lands; the UI only depends on the interface.
  const fixtureGateway = new FixtureGateway();
  const fixture = true;

  // Demo only: `?model=downloadable|downloading|unavailable` shows the other readiness paths with the fixture.
  const forced = new URLSearchParams(location.search).get('model') as LocalModelStatus | null;
  const gateway: InspectionGateway = forced
    ? Object.assign(Object.create(fixtureGateway), { localModelStatus: async () => forced })
    : fixtureGateway;
</script>

<header>
  <div class="inner">
    <h1>Hybrid Inspect</h1>
    <p class="label">Private-first service intake</p>
  </div>
</header>

<main>
  <Intake {gateway} {fixture} />
</main>

<style>
  header { border-bottom: 1px solid var(--k-lineSubtle); background: var(--k-surface); }
  .inner, main { max-width: 1280px; margin: 0 auto; padding: 0 clamp(16px, 3.25vw, 48px); }
  .inner { display: flex; align-items: baseline; gap: 12px; min-height: 64px; padding-top: 16px; padding-bottom: 16px; }
  h1 { font: var(--t-title); letter-spacing: -0.025em; }
  main { padding-top: 32px; padding-bottom: 64px; }
</style>
