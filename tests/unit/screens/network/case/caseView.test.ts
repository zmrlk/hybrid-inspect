import { describe, expect, it } from 'vitest';
import { DEMO_SEED } from '../../../../../src/data/memory/seed';
import { formatBytes, keptOnPhone, outcome, received, shortHash, timeline } from '../../../../../src/screens/network/case/caseView';

const base = DEMO_SEED.cases![0];

describe('network case view', () => {
  it('names what crossed to the network and only the kinds of data that stayed on the phone', () => {
    const c = structuredClone(base);
    c.payload.imageStored = true;
    c.payload.maskCount = 2;
    c.payload.site = null;
    c.privacyStats.findingsByKind = { face: 1, phone_number: 2, email: 0 };
    c.privacyStats.bytesKeptOnDevice = 2048;
    expect(received(c)).toMatch(/^Masked JPEG \(2 masks\) \+ \d of 6 card fields$/);
    expect(keptOnPhone(c)).toBe('Raw photo with face, phone number');
    c.payload.site = { addressLine: '12 Example Lane', postalCode: '00-001', city: 'Sampleton', contactName: null, contactPhone: '555-0100', accessNotes: null };
    expect(received(c)).toMatch(/ \+ site address, phone$/);
    c.payload.site = null;
    expect(received(c)).not.toMatch(/site/);
    c.payload.imageStored = false;
    expect(received(c)).toMatch(/^\d of 6 card fields$/);
    c.privacyStats = { ...c.privacyStats, bytesKeptOnDevice: 0, findingsByKind: {} };
    expect(keptOnPhone(c)).toBe('Nothing');
  });

  it('formats sizes and hashes without cutting numbers', () => {
    expect(formatBytes(96 * 1024)).toBe('96 KB');
    expect(formatBytes(2.84 * 1024 * 1024)).toBe('2.84 MB');
    expect(shortHash('9b1d0c4e' + '0'.repeat(48) + '3b4c5d6e')).toBe('9b1d0c4e…3b4c5d6e');
  });

  it('lists the decision before the approval and labels the outcome from the decision', () => {
    const c = structuredClone(base);
    c.payload.approvedAt = '2026-11-28T08:34:00Z';
    c.decision!.decidedAt = '2026-11-28T08:36:00Z';
    expect(timeline(c, 'Sam Rivera').map(e => e.id)).toEqual(['decision', 'approved']);
    expect(timeline(c, 'Sam Rivera')[1].initials).toBe('SR');
    expect(timeline(c, null, 'Procedure FA-104')[0].title).toBe('Diagnosis · Procedure FA-104');
    expect(timeline(c, null)[0].title).toBe(c.decision!.summary);
    expect(outcome(c)?.label).toContain(' · ');
    c.decision = null;
    expect(outcome(c)).toBeNull();
    expect(timeline(c, null).map(e => e.id)).toEqual(['approved']);
  });
});
