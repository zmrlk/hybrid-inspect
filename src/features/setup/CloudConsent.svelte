<script lang="ts">
  import { CLOUD_REVIEW_CONSENT_TEXT } from '../../lib/cloud/review';

  let { onconsent, oncancel }: { onconsent: () => void; oncancel: () => void } = $props();
</script>

<section class="consent" aria-labelledby="consent-title">
  <h2 id="consent-title">Review this photo in the cloud?</h2>
  <p class="warning">{CLOUD_REVIEW_CONSENT_TEXT}</p>
  <p>Nothing is sent until you confirm. Retake the photo first if it shows names, faces or addresses, or fill in the card manually instead.</p>
  <div class="actions">
    <button class="btn primary" onclick={onconsent}>Send photo to the cloud</button>
    <button class="btn link" onclick={oncancel}>Cancel</button>
  </div>
</section>

<style>
  .consent { display: grid; gap: 12px; }
  h2 { font: var(--t-section); }
  p { color: var(--k-textSecondary); }
  .warning { padding: 12px 16px; border-radius: var(--r-sm); background: var(--k-attentionBg); color: var(--k-attentionText); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 4px; }
</style>
