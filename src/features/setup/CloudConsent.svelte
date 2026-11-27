<script lang="ts">
  let { onconsent, oncancel }: { onconsent: () => void; oncancel: () => void } = $props();
</script>

<section class="consent" aria-labelledby="consent-title">
  <h2 id="consent-title">Review this photo in the cloud?</h2>
  <p>The on-device model is not available, so the first check would run in Google Cloud instead.</p>
  <ul>
    <li>Your <strong>photo and note leave this device</strong> and are processed by Gemini through Firebase AI Logic.</li>
    <li>Anything visible in the photo is sent too, including names, faces or addresses. Retake the photo first if it shows any.</li>
    <li>Nothing is sent until you confirm. You can fill in the card manually instead.</li>
  </ul>
  <div class="actions">
    <button class="btn primary" onclick={onconsent}>Send photo to the cloud</button>
    <button class="btn link" onclick={oncancel}>Cancel</button>
  </div>
</section>

<style>
  .consent { display: grid; gap: 12px; }
  h2 { font: var(--t-section); }
  ul { margin: 0; padding-left: 16px; display: grid; gap: 8px; color: var(--k-textSecondary); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 4px; }
</style>
