import type { DemoSeed } from '../../repository';
import { attachWalkthroughImages } from './images';
import { buildWalkthroughRecords } from './records';

export { buildExampleSeed } from './records';

export function buildSeed(day = new Date()): DemoSeed {
  const seed = buildWalkthroughRecords(day);
  attachWalkthroughImages(seed);
  return seed;
}

export const DEMO_SEED: DemoSeed = buildSeed();
