import { isPlaceholderConfig } from '../lib/firebase/app';
import { blobToPart, generateOnDevice, localModelStatus, onDeviceModel } from '../lib/ai/onDevice';
import { reviewLocally } from '../lib/ai/local';
import type { Part } from 'firebase/ai';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const result = $<HTMLPreElement>('result');

const TEXT_SCHEMA = {
  type: 'object',
  properties: { equipment: { type: 'string' }, severity: { enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] } },
  required: ['equipment', 'severity'],
};

const IMAGE_SCHEMA = {
  type: 'object',
  properties: { dominantColor: { type: 'string' }, visibleText: { type: 'string' } },
  required: ['dominantColor', 'visibleText'],
};

function show(state: 'running' | 'ok' | 'error', body: unknown) {
  result.dataset.state = state;
  result.textContent = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
}

async function refreshStatus() {
  $('api').textContent = 'LanguageModel' in globalThis ? 'present' : 'missing';
  $('config').textContent = isPlaceholderConfig ? 'placeholder' : 'project';
  $('availability').textContent = await localModelStatus().catch((e: unknown) => `error: ${String(e)}`);
}

async function probe(schema: object, parts: Part[]) {
  show('running', 'Running…');
  try {
    const { text, ms } = await generateOnDevice(onDeviceModel(schema), parts);
    let keys: string[] = [];
    try {
      keys = Object.keys(JSON.parse(text));
    } catch {
      keys = ['<not JSON>'];
    }
    show('ok', { inferenceSource: 'on_device', ms, keys, raw: text });
  } catch (e) {
    show('error', String(e));
  }
}

function sampleImage(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c62828';
  ctx.fillRect(0, 0, 320, 160);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('HX-200', 70, 100);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

$('prepare').addEventListener('click', async () => {
  show('running', 'Preparing on-device model…');
  try {
    await onDeviceModel(TEXT_SCHEMA).initializeDeviceModel((p) => {
      $<HTMLProgressElement>('progress').value = p;
    });
    show('ok', 'Model ready');
  } catch (e) {
    show('error', String(e));
  }
  await refreshStatus();
});

$('text').addEventListener('click', () =>
  probe(TEXT_SCHEMA, [{ type: 'text', text: 'Service note: the HX-200 air compressor loses pressure and stops after ten minutes. Return the equipment name and severity.' }]),
);

$('image').addEventListener('click', async () =>
  probe(IMAGE_SCHEMA, [await blobToPart(await sampleImage()), { type: 'text', text: 'Describe this image: the dominant background colour and the visible text.' }]),
);

$('review').addEventListener('click', async () => {
  const file = $<HTMLInputElement>('photo').files?.[0] ?? (await sampleImage());
  show('running', 'Reviewing…');
  try {
    show('ok', await reviewLocally(file, $<HTMLInputElement>('note').value));
  } catch (e) {
    show('error', { error: String(e), raw: (e as { raw?: unknown }).raw });
  }
});

void refreshStatus();
