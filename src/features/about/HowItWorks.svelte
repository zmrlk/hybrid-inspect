<script lang="ts">
  /** Set once the submission video is public; the link stays hidden until then. */
  const VIDEO_URL: string | null = null;
  // Flag names as of Chrome 158, which renamed the earlier Gemini Nano flags.
  const FLAGS = ['chrome://flags/#prompt-api-multimodal-input', 'chrome://flags/#prompt-api'];
  const OLDER_FLAG = 'chrome://flags/#prompt-api-for-gemini-nano-multimodal-input';

  const STAGES = [
    {
      where: 'Chrome on this laptop',
      title: 'Gemini Nano reviews the photo',
      mode: 'ONLY_ON_DEVICE',
      points: ['Photo check', 'Personal data with a 3×3 grid hint', 'Draft service card'],
    },
    {
      where: 'Privacy gate in the browser',
      title: 'You decide what may leave',
      mode: 'Mask · export · re-check · approve',
      points: ['Masked export without EXIF or GPS', 'Allow-listed card fields', 'Any edit voids the approval'],
    },
    {
      where: 'Google cloud',
      title: 'Gemini checks the warranty',
      mode: 'ONLY_IN_CLOUD',
      points: ['Reads the warranty PDF and cites the page', 'Looks up parts and stock in Firestore', 'Suggests repair steps'],
    },
  ];

  const SERVICES = [
    ['Firebase AI Logic', 'Gemini Nano on the device and Gemini in the cloud, with the source of every result taken from the SDK'],
    ['App Check', 'reCAPTCHA Enterprise attestation on calls from this app'],
    ['Cloud Firestore', 'parts catalogue and stock, read through function calling'],
    ['Remote Config', 'cloud model name and a switch to turn cloud escalation off'],
    ['Authentication', 'anonymous sign-in, no account needed'],
    ['Hosting', 'the demo you are looking at'],
  ];
</script>

<article class="how" aria-labelledby="how-title">
  <header class="intro">
    <h2 id="how-title">How Hybrid Inspect works</h2>
    <p>
      A pump technician photographs the pump, its nameplate or the damage and adds a short note. The raw photo is
      checked on this laptop. The cloud only sees what the technician approved, after any personal data is masked.
    </p>
  </header>

  <ol class="flow" aria-label="Where each step runs">
    {#each STAGES as s, i (s.where)}
      <li class="stage">
        <span class="label">{i + 1} · {s.where}</span>
        <h3>{s.title}</h3>
        <code>{s.mode}</code>
        <ul>{#each s.points as p (p)}<li>{p}</li>{/each}</ul>
      </li>
    {/each}
  </ol>
  <p class="detour">
    <strong>No on-device model?</strong> You can fill in the card manually, or send the photo for a cloud review after
    a consent screen that says the photo leaves this device.
  </p>

  <section aria-labelledby="data-title">
    <h3 id="data-title">What goes where</h3>
    <div class="where">
      <div><h4>Stays on this device</h4><p>The input photo, your note, the privacy findings and the editable card during the local review.</p></div>
      <div><h4>Sent only after you approve</h4><p>The approved card fields and the masked export, with its SHA-256, payload version and approval time.</p></div>
      <div><h4>Never leaves this device</h4><p>On the local path: the original photo file and its EXIF and GPS metadata.</p></div>
    </div>
    <p class="consent-note">
      <strong>With cloud review consent</strong> (only when this browser has no on-device model): the original photo and
      your note are sent to the cloud for the photo review. The warranty check still receives only the approved card and
      the masked export.
    </p>
  </section>

  <section aria-labelledby="services-title">
    <h3 id="services-title">Firebase services</h3>
    <dl class="services">
      {#each SERVICES as [name, use] (name)}<dt>{name}</dt><dd>{use}</dd>{/each}
    </dl>
  </section>

  <section aria-labelledby="judges-title" class="judges">
    <h3 id="judges-title">For judges</h3>
    <ol>
      <li>In desktop Chrome, set <code>{FLAGS[0]}</code> and <code>{FLAGS[1]}</code> to Enabled, then relaunch Chrome. Older Chrome: <code>{OLDER_FLAG}</code>.</li>
      <li>Open the app and select <strong>Download on-device model</strong>. Chrome downloads Gemini Nano once.</li>
      <li>Pick demo photo case-07 (badge in frame) or case-03 (leaking seal) and select <strong>Review on this device</strong>.</li>
    </ol>
    <p>Without the flag, the app still works: fill in the card manually or choose the cloud review with consent.</p>
    <p class="links">
      <a href="#intake">Back to the app</a>
      <a href="?demo=fixture">Open demo mode (synthetic results, labelled Demo fixture)</a>
      {#if VIDEO_URL}<a href={VIDEO_URL} target="_blank" rel="noopener">Watch the demo video</a>{/if}
    </p>
  </section>
</article>

<style>
  .how { display: grid; gap: 32px; max-width: 1080px; }
  .intro { display: grid; gap: 8px; max-width: 68ch; }
  h2 { font: var(--t-title); letter-spacing: -0.025em; }
  h3 { font: var(--t-section); }
  section { display: grid; gap: 12px; }
  code { font: var(--t-small); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; overflow-wrap: anywhere; }

  .flow { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 32px; counter-reset: none; }
  .stage { position: relative; display: grid; gap: 8px; align-content: start; padding: 16px; border-radius: var(--r-card); background: var(--k-surface); border: 1px solid var(--k-lineSubtle); box-shadow: var(--s-card); }
  .stage:not(:last-child)::after { content: '→'; position: absolute; right: -24px; top: 50%; transform: translateY(-50%); color: var(--k-textMuted); font: var(--t-section); }
  .stage:first-child { border-color: var(--k-successText); }
  .stage:last-child { border-color: var(--k-infoText); }
  .stage ul { margin: 0; padding-left: 16px; font: var(--t-small); color: var(--k-textSecondary); display: grid; gap: 4px; }
  .detour { font: var(--t-small); color: var(--k-textSecondary); padding: 12px 16px; border: 1px dashed var(--k-fieldBorder); border-radius: var(--r-sm); margin-top: -16px; }

  .where { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--k-line); border-radius: var(--r-sm); background: var(--k-surface); overflow: hidden; }
  .where > div { display: grid; gap: 4px; align-content: start; padding: 12px 16px; }
  .where > div + div { border-left: 1px solid var(--k-lineSubtle); }
  h4 { margin: 0; font: var(--t-ui); font-weight: 600; }
  .where p { color: var(--k-textSecondary); }
  .consent-note { font: var(--t-small); color: var(--k-textSecondary); }

  .services { margin: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 24px; }
  .services dt { font: var(--t-ui); font-weight: 600; }
  .services dd { margin: 0; color: var(--k-textSecondary); }

  .judges { padding: 24px; border-radius: var(--r-card); background: var(--k-surface); border: 1px solid var(--k-lineSubtle); }
  .judges ol { margin: 0; padding-left: 24px; display: grid; gap: 8px; }
  .links { display: flex; flex-wrap: wrap; gap: 8px 24px; }
  .links a { display: inline-flex; align-items: center; min-height: var(--hit); color: var(--k-text); text-underline-offset: 4px; }
  .links a:active { color: var(--k-textMuted); }

  @media (max-width: 860px) {
    .flow, .where { grid-template-columns: minmax(0, 1fr); }
    .stage:not(:last-child)::after { content: '↓'; right: auto; left: 50%; top: auto; bottom: -28px; transform: translateX(-50%); }
    .where > div + div { border-left: 0; border-top: 1px solid var(--k-lineSubtle); }
  }
</style>
