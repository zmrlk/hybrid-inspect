import { describe, expect, it } from 'vitest';
import { shellState } from '../../../../../src/screens/tech/_shell/shellState';
import type { Permission } from '../../../../../src/domain';

const routes = new Map<string, { permission?: Permission }>([
  ['/tech/today', { permission: 'case.read_own' }],
  ['/tech/customers', { permission: 'customer.local' }],
  ['/tech/capture', { permission: 'case.capture' }],
  ['/tech/messages', { permission: 'message.send' }],
  ['/tech/profile', {}],
]);
const app = { session: { can: () => true } };

describe('technician shell', () => {
  it('keeps the five destinations in order and the case query intact', () => {
    const from = 'https://example.test/?case=visit-303#/tech/profile';
    const { tabs } = shellState(app, routes, '/tech/profile');
    expect(tabs.map(tab => tab.label)).toEqual(['Today', 'Customers', 'Capture', 'Messages', 'Profile']);
    expect(tabs.map(tab => new URL(tab.href, from).search)).toEqual(tabs.map(() => '?case=visit-303'));
    expect(tabs.filter(tab => tab.current).map(tab => tab.label)).toEqual(['Profile']);
  });

  it.each(['/tech/case', '/tech/docs', '/tech/close', '/tech/device'])('selects only Today on the case route %s', (path) => {
    expect(shellState(app, routes, path).tabs.filter(tab => tab.current).map(tab => tab.label)).toEqual(['Today']);
  });

  it.each(['/tech/capture', '/tech/check', '/tech/mask', '/tech/approve', '/tech/decision'])('selects only Capture on the capture step %s', (path) => {
    expect(shellState(app, routes, path).tabs.filter(tab => tab.current).map(tab => tab.label)).toEqual(['Capture']);
  });

  it('omits missing routes and hides restricted tabs', () => {
    const partial = new Map(routes);
    partial.delete('/tech/profile');
    const session = { can: (permission?: Permission) => permission === undefined || permission === 'message.send' };
    const { tabs } = shellState({ session }, partial, '/tech/capture');
    expect(tabs).toEqual([{ href: '#/tech/messages', label: 'Messages', current: false }]);
  });
});
