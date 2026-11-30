import type { Repository, CaseApproval } from '../../data/repository';
import { decideOnSite, defaultDeps } from '../../ai/decision/decide';
import { reviewView } from '../../ai/decision/stopView';
import { decisionInput } from '../../screens/tech/approve/decision';
import { localModelStatus, OnDeviceUnavailableError } from '../ai/onDevice';
import { copy, queueExport } from './approvedExports';

/**
 * A decision the approval gate already made (STOP or review) is queued as it is. Otherwise STOP rules run even
 * on a device without Nano, and other cases need human review when the local model is unavailable.
 */
export async function approveOffline(repo: Repository, scope: string, approval: CaseApproval) {
  const { sharedCase } = approval;
  if (sharedCase.decision) {
    await queueExport(scope, approval);
    return sharedCase;
  }
  const input = await decisionInput(repo, sharedCase, null);
  const available = await localModelStatus().catch(() => 'unavailable');
  const decision = await decideOnSite(input, {
    ...defaultDeps,
    online: () => false,
    localModel() {
      if (available !== 'available') throw new OnDeviceUnavailableError(copy.noModel);
      return defaultDeps.localModel();
    },
  }).then(result => result.decision).catch(error => {
    if (!(error instanceof OnDeviceUnavailableError)) throw error;
    return reviewView({ origin: 'manual', offline: true, ms: 0, bytesSent: 0, decidedAt: input.now }, input.payload.card.symptom, copy.noModel);
  });
  const record = { ...sharedCase, decision };
  await queueExport(scope, { ...approval, sharedCase: record });
  return record;
}
