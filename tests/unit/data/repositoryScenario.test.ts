import { afterEach, describe } from 'vitest';
import { createMemoryRepository, type MemoryRepository } from '../../../src/data/memory/memoryRepository';
import { buildExampleSeed } from '../../../src/data/memory/seed';
import { repositoryScenario } from './repositoryScenario';

const open: MemoryRepository[] = [];
afterEach(() => open.splice(0).forEach((r) => r.close()));
let n = 0;

describe('repository scenario: memory', () => {
  repositoryScenario(async () => {
    const demoId = `scenario-${n++}`;
    const technician = createMemoryRepository(demoId, buildExampleSeed());
    const network = createMemoryRepository(demoId, buildExampleSeed());
    open.push(technician, network);
    // The later tab adopts the earlier tab's state over BroadcastChannel; let that handshake finish.
    await new Promise((r) => setTimeout(r, 50));
    return { technician, network };
  });
});
