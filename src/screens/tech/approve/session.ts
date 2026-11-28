import type { Membership, ServiceDecision, SharedCase } from '../../../domain';
import type { AiRun, LocalReview } from '../../../lib/contracts';
import { buildAuditEvent } from '../../../data/audit/events';
import { FixtureGateway } from '../../../lib/gateway/fixture';
import type { caseForApproval } from './preview';
import type { AppContext } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import { requestDecision } from './decision';

export interface ApprovalSession {
  repo: Repository;
  technicianId: string;
  review?: (image: Blob, note: string) => Promise<AiRun<LocalReview>>;
  save(data: Awaited<ReturnType<typeof caseForApproval>>): Promise<void>;
  /** One gateway call with the approved case and its masked image; `?demo=fixture` answers with a labelled stand-in. */
  decide(record: SharedCase, image: Blob): Promise<ServiceDecision>;
}

export function openApprovalSession(app: AppContext): ApprovalSession {
  const { repo, technicianId } = app;
  if (!technicianId || !app.session.can('case.capture')) throw new Error('A technician session is required to approve this case.');
  const member: Membership = app.session.membership;
  const fixture = new URLSearchParams(location.search).get('demo') === 'fixture';
  const gateway = fixture ? new FixtureGateway() : null;
  return {
    repo, technicianId,
    review: gateway && app.session.demoId === 'local' && app.session.uid === 'local_owner' ? gateway.reviewLocally.bind(gateway) : undefined,
    decide: (record, image) => requestDecision(repo, record, image, fixture),
    async save({ sharedCase, image }) {
      if (app.activeCaseId !== sharedCase.id || app.repo !== repo || app.technicianId !== technicianId || app.session.uid !== member.uid || !app.session.can('case.capture')) {
        throw new Error('Your session changed. Reopen the case before sharing it.');
      }
      const audit = await buildAuditEvent({
        networkId: member.networkId,
        actor: { uid: member.uid, roleIds: member.roleIds, technicianId }, at: sharedCase.payload.approvedAt,
      }, 'payload.approved', { kind: 'case', id: sharedCase.id }, null, sharedCase.payload.version);
      audit.id = sharedCase.id + '__approved';
      const created = await repo.approveCase({ sharedCase, audit, image });
      if (!created) {
        const saved = await repo.get('cases', sharedCase.id);
        if (saved?.payload.version !== sharedCase.payload.version || saved.payload.imageSha256 !== image.sha256) {
          throw new Error('A different version of this case was already shared.');
        }
      }
    },
  };
}
