import { buildSeed } from '../../../data/memory/seed';
import { createMemoryRepository } from '../../../data/memory/memoryRepository';
import type { Repository } from '../../../data/repository';

export interface DecisionSession {
  repository: Repository;
  technicianId: string;
  caseId: string | null;
}

let example: DecisionSession | undefined;

/** The local walkthrough uses the contract fixtures, including their original case ownership. */
export function demoDecisionSession(): DecisionSession {
  if (!example) {
    const seed = buildSeed();
    for (const record of seed.cases ?? []) {
      if (record.decision) {
        record.decision.origin = 'demo_fixture';
        record.decision.docAnswer.origin = 'demo_fixture';
      }
    }
    const sandboxKey = 'redactbay.decision.walkthrough';
    const sandbox = sessionStorage.getItem(sandboxKey) ?? crypto.randomUUID();
    sessionStorage.setItem(sandboxKey, sandbox);
    const member = seed.memberships!.find(m => m.roleIds.includes('tech_owner') && m.technicianId)!;
    example = {
      repository: createMemoryRepository(sandbox, seed), technicianId: member.technicianId!,
      caseId: new URLSearchParams(location.search).get('caseId'),
    };
  }
  return example;
}
