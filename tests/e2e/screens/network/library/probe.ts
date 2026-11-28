/**
 * Test-only tab on the local sandbox: adds field action drafts the way the A6 drafter stores them
 * and lists the field catalogue a technician is offered (approved actions only).
 */
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import type { FieldAction } from '../../../../../src/domain';

const repo = createMemoryRepository('local', DEMO_SEED);
const base = DEMO_SEED.fieldActions!.find((a) => a.displayCode === 'FA-104')!;
const outside = DEMO_SEED.docLibrary!.find((d) => d.source === 'web_search')!;
const draft = (patch: Partial<FieldAction>): FieldAction => ({
  ...base, status: 'ai_draft', approvedBy: null, thresholds: [], parts: [], draftedBy: { origin: 'in_cloud', at: '2026-11-28T10:00:00Z' }, ...patch,
});

document.getElementById('add')!.addEventListener('click', async () => {
  await repo.put('fieldActions', draft({
    id: 'fa_aw9_sensor', displayCode: 'FA-109', title: 'Replace outdoor temperature sensor',
    steps: ['Measure the sensor resistance at 25 C', 'Replace sensor AW9-TS-01 if it reads open or shorted'],
    parts: [{ partNumber: 'AW9-TS-01', qty: 1 }],
    source: { ...base.source, pdfPage: 19, quote: 'Measure the sensor resistance: 10 kOhm at 25 C. Replace sensor AW9-TS-01 if it reads open or shorted.' },
  }));
  await repo.put('fieldActions', draft({
    id: 'fa_hx1200_seal', displayCode: 'FA-311', packId: 'pack_halvorn_hx', requiredQualifications: [],
    filterBy: { manufacturer: 'Halvorn Industrial Pumps', family: 'industrial_pump' },
    title: 'Replace mechanical seal kit HX-1200-SK-07 on early production HX-1200 pumps with serial 2024-0001 to 2024-0420',
    source: { docId: outside.id, url: outside.url, source: 'web_search', pdfPage: 2, quote: 'Fit seal kit SK-07 on early HX-1200 units.' },
  }));
});

repo.subscribe('fieldActions', { status: 'approved' }, (actions) => {
  document.getElementById('catalogue')!.replaceChildren(
    ...actions.map((a) => Object.assign(document.createElement('li'), { textContent: a.displayCode })),
  );
});
