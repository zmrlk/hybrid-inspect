import espresso from '../../../contracts/examples/case-2-espresso-fix-on-site.json';
import pump from '../../../contracts/examples/case-3-industrial-pump-stop.json';
import { FieldActionSpec, parse, permissionsFor, type DevicePack, type DocLibraryEntry } from '../../domain';
import { splitPages } from '../../lib/cloud/warranty';
import { createActionDraftModel, draftActions } from './draft';

// The example entries point at Hosting; the dev server serves the same files from `public/demo/`.
const CASES = {
  correct_service_manual: { entry: espresso.DocLibraryEntry[0], pack: espresso.DevicePack[0], path: '/demo/espresso/duo2-service-manual' },
  borderline_warranty_terms: { entry: pump.DocLibraryEntry[0], pack: pump.DevicePack[0], path: '/demo/halvorn/warranty' },
};

const out = document.getElementById('result') as HTMLPreElement;
document.getElementById('run')!.addEventListener('click', async () => {
  out.dataset.state = 'running';
  const { getCloudConfig } = await import('../../lib/firebase/remote-config');
  const model = await createActionDraftModel((await getCloudConfig()).cloudModel);
  const rows = [];
  for (const [name, c] of Object.entries(CASES)) {
    try {
      const [pdf, text] = await Promise.all([fetch(`${c.path}.pdf`).then((r) => r.blob()), fetch(`${c.path}.txt`).then((r) => r.text())]);
      const doc = { entry: c.entry as DocLibraryEntry, pdf, pages: splitPages(text) };
      const result = await draftActions(doc, c.pack as DevicePack, [], permissionsFor(['net_knowledge']), model);
      result.drafts.forEach((d) => parse(FieldActionSpec, d.action));
      rows.push({ name, valid: true, ...result });
    } catch (e) {
      rows.push({ name, valid: false, error: String(e), raw: (e as { raw?: unknown }).raw });
    }
  }
  out.textContent = JSON.stringify(rows, null, 1);
  out.dataset.state = 'done';
});
