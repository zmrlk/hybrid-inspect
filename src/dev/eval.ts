import { prepareLocalModel, reviewLocallyDetailed } from '../lib/ai/local';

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
        const { run, sources } = await reviewLocallyDetailed(image, c.note);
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
