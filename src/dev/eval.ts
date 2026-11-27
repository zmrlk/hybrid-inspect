import { prepareLocalModel, reviewLocallyDetailed, type ReviewOptions } from '../lib/ai/local';

// Evaluation variants come from the page URL, e.g. ?maxSide=768&parallel=1&presence=when-unsure.
const query = new URLSearchParams(location.search);
const variant: ReviewOptions = {
  modelImageMaxSide: query.has('maxSide') ? Number(query.get('maxSide')) : undefined,
  parallel: query.get('parallel') === '1',
  presence: query.get('presence') === 'when-unsure' ? 'when-unsure' : 'always',
};

interface DemoCase { id: string; file: string; note: string; expected: unknown; expectedCard: unknown }

const result = document.getElementById('result') as HTMLPreElement;
const progress = document.getElementById('progress') as HTMLParagraphElement;

document.getElementById('run')!.addEventListener('click', async () => {
  result.dataset.state = 'running';
  const rows = [];
  try {
    await prepareLocalModel(() => {});
    const cases: DemoCase[] = await (await fetch('/demo/cases.json')).json();
    for (const [i, c] of cases.entries()) {
      progress.textContent = `${i + 1} / ${cases.length}: ${c.id}`;
      const image = await (await fetch(c.file)).blob();
      const started = performance.now();
      try {
        const { run, sources } = await reviewLocallyDetailed(image, c.note, variant);
        rows.push({ id: c.id, expected: c.expected, expectedCard: c.expectedCard, origin: run.origin, ms: run.ms, got: run.data, sources });
      } catch (e) {
        rows.push({ id: c.id, expected: c.expected, expectedCard: c.expectedCard, ms: Math.round(performance.now() - started), error: String(e), raw: (e as { raw?: unknown }).raw });
      }
    }
    result.textContent = JSON.stringify(rows);
    result.dataset.state = 'ok';
  } catch (e) {
    result.textContent = String(e);
    result.dataset.state = 'error';
  }
});

type Box = [x: number, y: number, width: number, height: number];

// Where the synthetic personal data sits in the demo images (image pixels, 1024x768).
const BADGE: Box = [690, 80, 305, 205];
const MASKS: Record<string, Box> = { 'case-07': BADGE, 'case-08': [25, 535, 360, 195], 'case-09': [615, 540, 375, 180], 'case-12': BADGE };
// Negative control: a mask that covers nothing personal, so the re-check must still find the data.
const WRONG_MASK: Box = [20, 20, 200, 120];
const PASSES = 3;

async function maskedExport(file: string, box: Box): Promise<Blob> {
  const bitmap = await createImageBitmap(await (await fetch(file)).blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(...box);
  return canvas.convertToBlob({ type: 'image/png' });
}

document.getElementById('masked')!.addEventListener('click', async () => {
  result.dataset.state = 'running';
  const rows = [];
  try {
    await prepareLocalModel(() => {});
    const cases: DemoCase[] = await (await fetch('/demo/cases.json')).json();
    for (const c of cases.filter((x) => MASKS[x.id])) {
      for (const [mask, box, expected] of [['correct', MASKS[c.id], 'CLEAN'], ['wrong', WRONG_MASK, 'PERSONAL_DATA']] as const) {
        const image = await maskedExport(c.file, box);
        for (let pass = 1; pass <= PASSES; pass++) {
          progress.textContent = `${c.id} ${mask} mask, pass ${pass}`;
          try {
            const { run, sources } = await reviewLocallyDetailed(image, '', { ...variant, masked: true });
            rows.push({ id: c.id, mask, pass, expected, got: run.data.privacy, findings: run.data.findings, ms: run.ms, origin: run.origin, sources });
          } catch (e) {
            rows.push({ id: c.id, mask, pass, expected, error: String(e) });
          }
        }
      }
    }
    result.textContent = JSON.stringify(rows);
    result.dataset.state = 'ok';
  } catch (e) {
    result.textContent = String(e);
    result.dataset.state = 'error';
  }
});
