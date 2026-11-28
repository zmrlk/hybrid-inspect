import { createServer } from 'vite';
import type { DemoSeed } from '../../../../../src/data/repository';

/**
 * The walkthrough records as the app builds them. Loaded through Vite because the seed imports
 * contract JSON without import attributes, which Node refuses outside a bundler.
 */
export async function walkthroughRecords(): Promise<DemoSeed> {
  const server = await createServer({ appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } });
  try {
    const { buildWalkthroughRecords } = await server.ssrLoadModule('/src/data/memory/seed/records.ts');
    return buildWalkthroughRecords();
  } finally {
    await server.close();
  }
}
