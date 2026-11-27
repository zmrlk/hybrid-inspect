import type { SharedCase } from '../../domain';
import { prepareLocalModel } from '../../lib/ai/local';
import { firebaseTriageModels, triageCase } from './triage';
import fixExample from '../../../contracts/examples/case-2-espresso-fix-on-site.json';
import stopExample from '../../../contracts/examples/case-3-industrial-pump-stop.json';

const cases = [
  { id: 'fix-on-site', sharedCase: fixExample.SharedCase[0] as SharedCase },
  { id: 'stop', sharedCase: stopExample.SharedCase[0] as SharedCase },
];

const result = document.getElementById('result') as HTMLPreElement;
const progress = document.getElementById('progress') as HTMLParagraphElement;

document.getElementById('run')!.addEventListener('click', async () => {
  result.dataset.state = 'running';
  const rows = [];
  try {
    await prepareLocalModel(() => {}).catch(() => {});
    const preferred = firebaseTriageModels();
    const cloudOnly = { ...preferred, preferred: preferred.cloud };
    for (const [path, models] of [['prefer_on_device', preferred], ['only_in_cloud', cloudOnly]] as const) {
      for (const c of cases) {
        for (const attempt of [1, 2]) {
          progress.textContent = `${path} ${c.id} #${attempt}`;
          rows.push({ path, case: c.id, attempt, ...(await triageCase(c.sharedCase, models)) });
        }
      }
    }
    result.textContent = JSON.stringify(rows, null, 2);
    result.dataset.state = 'ok';
  } catch (e) {
    result.textContent = String(e);
    result.dataset.state = 'error';
  }
});
