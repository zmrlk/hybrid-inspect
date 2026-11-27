/** Test page for the draft store; served by the dev server only, `?case=<id>` selects the case. */
import type { ActiveCaseDraft } from '../../domain';
import { openDraftStore } from './activeCaseDraft';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const id = new URLSearchParams(location.search).get('case') ?? 'case_a';
$('case').textContent = id;

const emptyCard = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };
const now = new Date().toISOString();
let draft: ActiveCaseDraft = {
  id, workOrderId: null, visitId: null, deviceId: null, rawPhoto: null, note: '', masks: [], review: null,
  maskedExport: null, card: emptyCard, site: null, startedAt: now, updatedAt: now,
};

function showError(message: string) {
  $('error').textContent = message;
  $('status').textContent = '';
}

async function render() {
  ($('note') as HTMLTextAreaElement).value = draft.note;
  $('masks').textContent = `Masks: ${draft.masks.length}`;
  $('approval').textContent = (await store.isApproved(id)) ? 'Approved' : 'Not approved';
  const img = document.querySelector('img')!;
  if (draft.rawPhoto) {
    img.src = URL.createObjectURL(draft.rawPhoto);
    img.dataset.bytes = String(draft.rawPhoto.size);
    img.hidden = false;
  }
}

async function save(change: Partial<ActiveCaseDraft>) {
  draft = { ...draft, ...change, updatedAt: new Date().toISOString() };
  try {
    await store.save(draft);
    $('error').textContent = '';
    $('status').textContent = 'Saved on this device';
  } catch (e) {
    showError((e as Error).message);
  }
  await render();
}

async function photo(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = id === 'case_a' ? '#c04040' : '#4040c0';
  ctx.fillRect(0, 0, 64, 48);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg'));
}

const store = await openDraftStore().catch((e: Error) => {
  showError(e.message);
  throw e;
});
draft = (await store.load(id)) ?? draft;
await render();

$('note').addEventListener('input', (e) => save({ note: (e.target as HTMLTextAreaElement).value }));
$('photo').addEventListener('click', async () => save({ rawPhoto: await photo() }));
$('mask').addEventListener('click', () => save({ masks: [...draft.masks, { x: 4, y: 4, width: 16, height: 8 }] }));
$('approve').addEventListener('click', async () => {
  try {
    await store.approve(id);
  } catch (e) {
    showError((e as Error).message);
  }
  await render();
});
document.body.dataset.ready = 'true';
