import { describe, expect, it } from 'vitest';
import { InvalidTransitionError, assertTransition, canTransition, permissionsFor } from '../../../src/domain';

const tech = permissionsFor(['technician']);
const warranty = permissionsFor(['net_warranty']);

describe('state machines', () => {
  it('lets the technician submit and the warranty officer decide a claim', () => {
    expect(canTransition('claim', 'draft', 'submitted', tech)).toBe(true);
    expect(canTransition('claim', 'submitted', 'unjustified', warranty)).toBe(true);
    expect(canTransition('claim', 'needs_info', 'submitted', tech)).toBe(true);
  });

  it('does not let the technician decide or mark a claim unjustified', () => {
    expect(canTransition('claim', 'submitted', 'accepted', tech)).toBe(false);
    expect(canTransition('claim', 'draft', 'unjustified', tech)).toBe(false);
    expect(canTransition('claim', 'draft', 'unjustified', warranty)).toBe(false);
  });

  it('rejects transitions that do not exist, with a reason', () => {
    expect(() => assertTransition('fieldAction', 'withdrawn', 'approved', permissionsFor(['net_knowledge']))).toThrow(InvalidTransitionError);
    expect(() => assertTransition('visit', 'planned', 'on_site', warranty)).toThrow('needs case.capture');
  });

  it('models a second visit for the same work order', () => {
    const coordinator = permissionsFor(['net_coordinator']);
    expect(canTransition('workOrder', 'in_progress', 'second_visit_needed', tech)).toBe(true);
    expect(canTransition('workOrder', 'second_visit_needed', 'scheduled', coordinator)).toBe(true);
  });
});
