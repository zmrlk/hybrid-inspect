<script lang="ts">
  import { FixtureGateway } from './lib/gateway/fixture';

  // 1x1 transparent PNG: the fixture ignores pixels, it only needs a real image Blob.
  const SAMPLE_PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const sample = new Blob([Uint8Array.from(atob(SAMPLE_PNG), (c) => c.charCodeAt(0))], { type: 'image/png' });
  const gateway = new FixtureGateway();

  let output = $state('');
  let busy = $state(false);

  async function review() {
    busy = true;
    try {
      output = JSON.stringify(await gateway.reviewLocally(sample, 'Compressor loses pressure'), null, 2);
    } catch (e) {
      output = String(e);
    } finally {
      busy = false;
    }
  }
</script>

<main>
  <h1>Hybrid Inspect</h1>
  <button onclick={review} disabled={busy}>{busy ? 'Reviewing…' : 'Review sample photo'}</button>
  <pre>{output}</pre>
</main>
