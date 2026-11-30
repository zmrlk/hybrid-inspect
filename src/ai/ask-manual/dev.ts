import type { DocLibraryEntry } from '../../domain/records';
import { splitPages } from '../../lib/cloud/warranty';
import { askManual, citationHref, createAskModel } from './answer';

const URL_ = 'https://hybrid-inspect-2026.web.app/demo/warranty-hx.pdf';
const entry: DocLibraryEntry = {
  id: 'doc_halvorn_warranty', networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps',
  models: ['HX-450', 'HX-850', 'HX-1200'], kind: 'warranty_terms', title: 'Limited Warranty, HX Series',
  url: URL_, language: 'en', version: '1', source: 'library', status: 'verified',
  proposedBy: { role: 'net_knowledge', id: 'net_kn_01', at: '2026-11-01T09:00:00Z' },
  verifiedBy: { id: 'net_admin_01', at: '2026-11-02T09:00:00Z' }, pages: 4,
};
const target = { networkId: 'net_aurel', manufacturer: 'Halvorn Industrial Pumps', model: 'HX-450' };
const CASES: [string, string, DocLibraryEntry][] = [
  ['answered', 'Is pump damage from dry running covered by the warranty?', entry],
  ['outside_docs', 'What torque do the impeller bolts need?', entry],
  ['unreachable_host', 'Is pump damage from dry running covered by the warranty?', { ...entry, url: 'https://manuals.invalid/hx-warranty.pdf' }],
  ['missing_file', 'Is pump damage from dry running covered by the warranty?', { ...entry, url: 'https://hybrid-inspect-2026.web.app/demo/missing-manual.pdf' }],
];

const out = document.querySelector<HTMLPreElement>('#result')!;
document.querySelector('#run')!.addEventListener('click', async () => {
  out.dataset.state = 'running';
  const model = await createAskModel();
  const results = [];
  for (const [name, question, e] of CASES) {
    try {
      // The unreachable case has no page text either, so give it the real pages to reach the model.
      const { docAnswer, rejected } = await askManual({ question, entry: e, target, customerNames: [] }, model, async () => {
        const res = await fetch('/demo/warranty-hx.txt');
        return splitPages(await res.text());
      });
      results.push({ name, rejected, href: docAnswer.citations[0] ? citationHref(docAnswer.citations[0]) : null, docAnswer });
    } catch (err) {
      results.push({ name, error: (err as Error).message });
    }
  }
  out.textContent = JSON.stringify(results, null, 2);
  out.dataset.state = 'done';
});
