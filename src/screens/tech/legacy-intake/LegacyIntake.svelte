<script lang="ts">
  import type { InspectionGateway, LocalModelStatus } from '../../../lib/contracts';
  import { FIXTURE_TAGS, FixtureGateway } from '../../../lib/gateway/fixture';
  import Intake from '../../../features/intake/Intake.svelte';
  import HowItWorks from '../../../features/about/HowItWorks.svelte';
  import { DEMO_VERDICTS } from '../../../features/result/demoVerdicts';
  import { FirebaseGateway, type CloudGateway } from '../../../lib/gateway/firebase';
  import { warmUpLocalModel } from '../../../lib/ai/local';
  import { runCloud } from '../../../lib/cloud/resilience';
  import { reviewInCloudWithConsent } from '../../../lib/cloud/review';
  import { resolveWarranty } from '../../../lib/cloud/warranty';
  import { ensureSignedIn } from '../../../lib/firebase/auth';

  const params = new URLSearchParams(location.search);
  // `?demo=fixture` is the only way to the fixture; every result then carries the "Demo fixture" source.
  const fixture = params.get('demo') === 'fixture';

  const cloud: CloudGateway = {
    reviewInCloudWithConsent: (image, note) => runCloud(async () => {
      await ensureSignedIn();
      return reviewInCloudWithConsent(image, note);
    }),
    resolveWarranty: (payload) => runCloud(async () => {
      await ensureSignedIn();
      return resolveWarranty(payload);
    }),
  };

  function fixtureGateway(): InspectionGateway {
    const base = new FixtureGateway();
    // `?model=downloadable|downloading|unavailable` and
    // `?verdict=NOT_COVERED|NEEDS_REVIEW|INSUFFICIENT_EVIDENCE|worst|error` show the other paths.
    const forcedModel = params.get('model') as LocalModelStatus | null;
    const forcedVerdict = params.get('verdict');
    const overrides: Partial<InspectionGateway> = {};
    if (forcedModel) overrides.localModelStatus = async () => forcedModel;
    // `&recheck=personal`: the re-check of the masked export (empty note) still reports personal data.
    if (params.get('recheck') === 'personal') {
      overrides.reviewLocally = (image, note) => base.reviewLocally(image, note === '' ? FIXTURE_TAGS.badge : note);
    }
    if (forcedVerdict === 'error') overrides.resolveWarranty = async () => { throw new Error('Network request failed'); };
    else if (forcedVerdict && forcedVerdict in DEMO_VERDICTS) {
      const data = DEMO_VERDICTS[forcedVerdict as keyof typeof DEMO_VERDICTS];
      overrides.resolveWarranty = async (payload) => ({ ...(await base.resolveWarranty(payload)), data });
    }
    return Object.assign(Object.create(base), overrides);
  }

  const gateway: InspectionGateway = fixture ? fixtureGateway() : new FirebaseGateway(cloud);

  // A hash keeps the intake mounted (and its photo and card) while the explainer is open.
  let about = $state(location.hash === '#how-it-works');
  $effect(() => {
    const sync = () => { about = location.hash === '#how-it-works'; };
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  });
</script>

<header>
  <div class="inner">
    <h1>RedactBay</h1>
    <p class="label">Private-first service intake</p>
    <a class="nav" href={about ? '#intake' : '#how-it-works'} aria-current={about ? 'page' : undefined}>{about ? 'Back to the app' : 'How it works'}</a>
  </div>
</header>

<div class="body">
  <div hidden={about}><Intake {gateway} {fixture} warmUp={fixture ? undefined : warmUpLocalModel} /></div>
  {#if about}<HowItWorks />{/if}
</div>

<style>
  header { border-bottom: 1px solid var(--k-lineSubtle); background: var(--k-surface); }
  .inner, .body { max-width: 1280px; margin: 0 auto; padding: 0 clamp(16px, 3.25vw, 48px); }
  .inner { display: flex; align-items: baseline; gap: 12px; min-height: 64px; padding-top: 16px; padding-bottom: 16px; }
  h1 { font: var(--t-title); letter-spacing: -0.025em; }
  .nav { margin-left: auto; display: inline-flex; align-items: center; min-height: var(--hit); color: var(--k-text); font: var(--t-ui); text-underline-offset: 4px; }
  .nav:active { color: var(--k-textMuted); }
  @media (max-width: 600px) { .inner .label { display: none; } }
  .body { padding-top: 32px; padding-bottom: 64px; }
</style>
