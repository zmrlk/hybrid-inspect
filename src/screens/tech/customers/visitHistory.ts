import type { Customer, SharedCase } from '../../../domain';
import type { Job } from './directory';
import { paymentText } from '../job/strings';

/**
 * A visit line built from the job and its approved network case, so the payment reads in the
 * current language. Entries without a job on this device keep the summary stored when they closed.
 */
export function visitLine(entry: Customer['history'][number], job: Job | undefined, record: SharedCase | undefined): string {
  if (!job) return entry.summary;
  const outcome = record?.decision?.summary || record?.payload.card.nextStep;
  return [
    job.device,
    record?.payload.card.symptom || job.fault,
    outcome && (record?.decision?.kind === 'stop' ? 'STOP · ' + outcome : outcome),
    paymentText(job),
  ].filter(Boolean).join(' · ');
}
