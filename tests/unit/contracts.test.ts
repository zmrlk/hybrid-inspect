import { describe, expect, it } from 'vitest';
import { InvalidModelOutputError, parseLocalReview, parseWarrantyVerdict } from '../../src/lib/contracts.validate';
import { FIXTURE_REVIEWS, FIXTURE_VERDICT } from '../../src/lib/gateway/fixture';

function invalid(fn: () => unknown): InvalidModelOutputError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(InvalidModelOutputError);
    return e as InvalidModelOutputError;
  }
  throw new Error('expected InvalidModelOutputError');
}

describe('parseLocalReview', () => {
  const valid = FIXTURE_REVIEWS.badge;

  it('accepts a valid JSON string and an already parsed object', () => {
    expect(parseLocalReview(JSON.stringify(valid))).toEqual(valid);
    expect(parseLocalReview(valid)).toEqual(valid);
  });

  it('rejects a missing field', () => {
    const { card: _card, ...rest } = valid;
    expect(invalid(() => parseLocalReview(rest)).message).toContain('$.card');
  });

  it('rejects a wrong enum value', () => {
    const raw = JSON.stringify({ ...valid, photoCheck: 'GOOD' });
    const err = invalid(() => parseLocalReview(raw));
    expect(err.message).toContain('$.photoCheck');
    expect(err.raw).toBe(raw);
  });

  it('rejects a wrong enum inside a nested array', () => {
    const bad = { ...valid, findings: [{ ...valid.findings[0], kind: 'tattoo' }] };
    expect(invalid(() => parseLocalReview(bad)).message).toContain('$.findings[0].kind');
  });

  it('rejects truncated JSON', () => {
    const raw = JSON.stringify(valid).slice(0, 40);
    expect(invalid(() => parseLocalReview(raw)).raw).toBe(raw);
  });

  it('drops extra fields', () => {
    const parsed = parseLocalReview({ ...valid, confidence: 0.9, card: { ...valid.card, color: 'red' } });
    expect(parsed).toEqual(valid);
    expect(parsed).not.toHaveProperty('confidence');
    expect(parsed.card).not.toHaveProperty('color');
  });
});

describe('parseWarrantyVerdict', () => {
  it('accepts a valid verdict', () => {
    expect(parseWarrantyVerdict(JSON.stringify(FIXTURE_VERDICT))).toEqual(FIXTURE_VERDICT);
  });

  it('rejects a missing field', () => {
    const { reason: _reason, ...rest } = FIXTURE_VERDICT;
    expect(invalid(() => parseWarrantyVerdict(rest)).message).toContain('$.reason');
  });

  it('rejects a wrong enum value', () => {
    expect(invalid(() => parseWarrantyVerdict({ ...FIXTURE_VERDICT, status: 'MAYBE' })).message).toContain('$.status');
  });

  it('rejects a non-numeric price', () => {
    const bad = { ...FIXTURE_VERDICT, parts: [{ ...FIXTURE_VERDICT.parts[0], priceEur: '18.5' }] };
    expect(invalid(() => parseWarrantyVerdict(bad)).message).toContain('$.parts[0].priceEur');
  });

  it('rejects truncated JSON', () => {
    invalid(() => parseWarrantyVerdict(JSON.stringify(FIXTURE_VERDICT).slice(0, -5)));
  });
});
