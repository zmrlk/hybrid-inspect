import type { CustomerDirectory } from '../customers/directory';
import { recordVisit, updateJob } from '../job/jobs';
import type { LocalOrder } from './catalog';

export function recordOrder(directory: CustomerDirectory, id: string, order: LocalOrder, now: Date) {
  const updated = updateJob(directory, id, job => {
    if (job.closedAt || job.localOrders?.some(item => item.code === order.code)) return job;
    return { ...job, localOrders: [...job.localOrders ?? [], order] };
  });
  const job = updated.jobs?.find(item => item.id === id);
  if (job === directory.jobs?.find(item => item.id === id)) return directory;
  return recordVisit(updated, id, now);
}
