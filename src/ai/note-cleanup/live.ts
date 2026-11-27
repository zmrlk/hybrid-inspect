import { prepareLocalModel } from '../../lib/ai/local';
import { cleanNote, dictateLocally, installLocalSpeech, localSpeechStatus } from './clean';

const cases = [
  {
    id: 'regular',
    note: 'Halvorn H-200 boiler at the bakery, error E04 and water dripping under the heat exchanger. Owner Marta Kowalczyk, call her on 0612 345 678 before Thursday, or marta.k@example.test.',
    mustKeep: ['E04'],
    mustDrop: ['Marta', 'Kowalczyk', '0612', '345 678', 'example.test'],
  },
  {
    // A customer who shares the brand name, a name without a cue word, and a phone split across words.
    id: 'boundary',
    note: 'Grace Halvorn says her Halvorn H-200 shows E09 after the power cut and the fan rattles. Her son Piotr picks up on 0790 111 222.',
    mustKeep: ['E09'],
    mustDrop: ['Grace', 'Piotr', '0790', '111 222'],
  },
];

const result = document.getElementById('result') as HTMLPreElement;
const progress = document.getElementById('progress') as HTMLParagraphElement;

document.getElementById('run')!.addEventListener('click', async () => {
  result.dataset.state = 'running';
  const rows = [];
  try {
    await prepareLocalModel(() => {}).catch(() => {});
    const speech = await localSpeechStatus();
    for (const c of cases) {
      for (const attempt of [1, 2]) {
        progress.textContent = `${c.id} #${attempt}`;
        const before = performance.getEntriesByType('resource').length;
        const r = await cleanNote(c.note);
        const requests = performance.getEntriesByType('resource').slice(before).map((e) => e.name);
        const card = r.symptom ?? '';
        rows.push({
          case: c.id, attempt, origin: r.origin, ms: r.ms, requests, modelError: r.modelError,
          symptom: r.symptom, marked: r.marked,
          valid: c.mustKeep.every((k) => card.includes(k)) && c.mustDrop.every((k) => !card.includes(k) && !r.marked.includes(k)),
        });
      }
    }
    result.textContent = JSON.stringify({ speech, rows }, null, 2);
    result.dataset.state = 'ok';
  } catch (e) {
    result.textContent = String(e);
    result.dataset.state = 'error';
  }
});

async function dictate(ms: number, interrupt: boolean) {
  result.dataset.state = 'running';
  try {
    let speech = await localSpeechStatus();
    const installed = speech === 'available' ? null : await installLocalSpeech();
    speech = await localSpeechStatus();
    const before = performance.getEntriesByType('resource').length;
    const d = dictateLocally();
    setTimeout(() => (interrupt ? d.abort() : d.stop()), ms);
    const transcript = await d.text;
    const requests = performance.getEntriesByType('resource').slice(before).map((e) => e.name);
    const cleaned = interrupt ? null : await cleanNote(transcript);
    result.textContent = JSON.stringify({ speech, installed, interrupt, transcript, requests, cleaned }, null, 2);
    result.dataset.state = 'ok';
  } catch (e) {
    result.textContent = String(e);
    result.dataset.state = 'error';
  }
}

document.getElementById('dictate')!.addEventListener('click', () => dictate(6000, false));
document.getElementById('interrupt')!.addEventListener('click', () => dictate(2000, true));
