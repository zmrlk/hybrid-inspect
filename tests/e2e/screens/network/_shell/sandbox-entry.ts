// Only the Playwright fixture server uses this entry. Production starts at src/main.ts.
import { useApp } from '../../../../../src/app/context.svelte';
import { createMemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import { buildSeed } from '../../../../../src/data/memory/seed';
import networkFixture from '../../../../../contracts/examples/network.json';

const demo = networkFixture.Demo[0];
declare global {
  interface Window {
    fixtureUser: () => Promise<'uid_owner' | 'uid_iphone'>;
  }
}

const uid = await window.fixtureUser();
const repo = createMemoryRepository(demo.id, buildSeed());
const membership = await repo.get('memberships', uid);
if (!membership) throw new Error('Missing sandbox membership.');
const network = await repo.get('networks', membership.networkId);
if (!network) throw new Error('Missing service network.');
await repo.put('networks', { ...network, name: 'Tavmelby Regional Service Centre for Heat Pumps, Espresso Systems and Industrial Pump Maintenance' });

useApp().connect({ uid, demoId: demo.id, ownerUid: demo.ownerUid, membership, repo });
await import('../../../../../src/main');
