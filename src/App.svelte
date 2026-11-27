<script lang="ts">
  import type { InspectionGateway, LocalModelStatus } from './lib/contracts';
  import { FixtureGateway } from './lib/gateway/fixture';
  import Intake from './features/intake/Intake.svelte';
  import { DEMO_VERDICTS } from './features/result/demoVerdicts';

  // The real Firebase gateway replaces this once it lands; the UI only depends on the interface.
  const fixtureGateway = new FixtureGateway();
  const fixture = true;

  // Demo only, fixture gateway: `?model=downloadable|downloading|unavailable` and
  // `?verdict=NOT_COVERED|NEEDS_REVIEW|INSUFFICIENT_EVIDENCE|worst|error` show the other paths.
  const params = new URLSearchParams(location.search);
  const forcedModel = params.get('model') as LocalModelStatus | null;
  const forcedVerdict = params.get('verdict');
  const overrides: Partial<InspectionGateway> = {};
  if (forcedModel) overrides.localModelStatus = async () => forcedModel;
  if (forcedVerdict === 'error') overrides.resolveWarranty = async () => { throw new Error('Network request failed'); };
  else if (forcedVerdict && forcedVerdict in DEMO_VERDICTS) {
    const data = DEMO_VERDICTS[forcedVerdict as keyof typeof DEMO_VERDICTS];
    overrides.resolveWarranty = async (payload) => ({ ...(await fixtureGateway.resolveWarranty(payload)), data });
  }
  const gateway: InspectionGateway = Object.assign(Object.create(fixtureGateway), overrides);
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
