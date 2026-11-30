import { strings as s } from './strings';
import type { Membership, ServiceDecision, SharedCase } from '../../../domain';
import type { AiRun, LocalReview } from '../../../lib/contracts';
import { buildAuditEvent } from '../../../data/audit/events';
import { FixtureGateway } from '../../../lib/gateway/fixture';
import type { caseForApproval } from './preview';
import type { AppContext } from '../../../app/context.svelte';
import type { Repository } from '../../../data/repository';
import { scopeOf } from '../../../lib/drafts/approvedExports';
import { approveOffline } from '../../../lib/drafts/offlineDecision';
import { assertCardPrivacy } from '../../../lib/privacy/payload';
import { localCustomerNames } from '../customers/directory';
import { readCaseDocs } from '../docs/docs';
import { reviewView } from '../../../ai/decision/stopView';
import { requestDecision } from './decision';

export interface ApprovalSession {
  repo: Repository;
  technicianId: string;
  review?: (image: Blob, note: string) => Promise<AiRun<LocalReview>>;
  save(data: Awaited<ReturnType<typeof caseForApproval>>, caseNames?: readonly string[]): Promise<void>;
  /** One gateway call with the approved case and its masked image; `?demo=fixture` answers with a labelled stand-in. */
  decide(record: SharedCase, image: Blob): Promise<ServiceDecision>;
}

export function openApprovalSession(app: AppContext): ApprovalSession {
  const { repo, technicianId } = app;
  if (!technicianId || !app.session.can('case.capture')) throw new Error(s.sessionRequired);
  const member: Membership = app.session.membership;
  const fixture = new URLSearchParams(location.search).get('demo') === 'fixture';
  const gateway = fixture ? new FixtureGateway() : null;
  let queued: SharedCase | undefined;
  const scope = scopeOf(app);
  return {
    repo, technicianId,
    review: gateway && app.session.demoId === 'local' && app.session.uid === 'local_owner' ? gateway.reviewLocally.bind(gateway) : undefined,
    async decide(record, image) {
      if (queued?.decision && queued.payload.version === record.payload.version) return queued.decision;
      return requestDecision(repo, record, image, fixture);
    },
    async save({ sharedCase, image }, caseNames = []) {
      const names = await localCustomerNames(app);
      assertCardPrivacy(sharedCase.payload.card, [...names, ...caseNames, sharedCase.payload.site?.contactName ?? '']);
      if (app.activeCaseId !== sharedCase.id || app.repo !== repo || app.technicianId !== technicianId || app.session.uid !== member.uid || !app.session.can('case.capture')) {
        throw new Error(s.sessionChanged);
      }
      const audit = await buildAuditEvent({
        networkId: member.networkId,
        actor: { uid: member.uid, roleIds: member.roleIds, technicianId }, at: sharedCase.payload.approvedAt,
      }, 'payload.approved', { kind: 'case', id: sharedCase.id }, null, sharedCase.payload.version);
      audit.id = sharedCase.id + '__approved';
      // The private note never leaves the device, so a STOP or review it triggered is saved as the case decision.
      const gate = await readCaseDocs(app);
      if (gate?.repairBlocked) {
        const stop = gate.stops.find(hit => hit.decision === 'stop') ?? gate.stops[0];
        sharedCase = { ...sharedCase, decision: reviewView({
          origin: 'manual', ms: 0, bytesSent: 0, decidedAt: sharedCase.payload.approvedAt, offline: !navigator.onLine,
        }, sharedCase.payload.card.symptom, stop?.message ?? 'Ask the network to review this case.',
        stop?.decision ?? 'escalate', gate.stops.map(hit => hit.ruleId)) };
      }
      if (!navigator.onLine) {
        queued = await approveOffline(repo, scope, { sharedCase, audit, image });
        return;
      }
      const created = await repo.approveCase({ sharedCase, audit, image });
      if (!created) {
        const saved = await repo.get('cases', sharedCase.id);
        if (saved?.payload.version !== sharedCase.payload.version || saved.payload.imageSha256 !== image.sha256) {
          throw new Error(s.alreadyShared);
        }
      }
    },
  };
}
