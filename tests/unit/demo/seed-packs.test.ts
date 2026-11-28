import { describe, expect, it } from 'vitest';
import { buildExampleSeed, buildWalkthroughRecords } from '../../../src/data/memory/seed/records';
import type { DemoSeed } from '../../../src/data/repository';
import { docTarget, docsForModel } from '../../../src/domain/docs/library';
import { matchPack } from '../../../src/domain/packs/match';

const seeds: [string, DemoSeed][] = [
  ['example seed', buildExampleSeed()],
  ['walkthrough', buildWalkthroughRecords(new Date('2026-11-30T08:00:00Z'))],
];

describe.each(seeds)('%s devices', (_, seed) => {
  it.each(seed.devices!.map((d) => [d.id, d] as const))('%s has a pack for its model and a verified document', (_, device) => {
    const match = matchPack(seed.devicePacks!, { model: device.model, serialNumber: device.serialNumber });
    // An unreadable serial still leaves the pack as the only candidate; only an unknown model has none.
    const packs = match.status === 'matched' ? [match.pack] : match.candidates;
    expect(packs, `${device.model}: ${match.status === 'matched' ? 'matched' : match.reason}`).toHaveLength(1);
    expect(docsForModel(seed.docLibrary!, docTarget(device, packs[0])).length).toBeGreaterThan(0);
  });
});
