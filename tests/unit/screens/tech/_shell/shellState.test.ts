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
const app = { session: { can: () => true }, pendingCaseCount: 0 };

describe('technician shell', () => {
  it('keeps the five destinations in order and the case query intact', () => {
    const from = 'https://example.test/?case=visit-303#/tech/profile';
    const { tabs } = shellState(app, routes, '/tech/profile', true);
    expect(tabs.map(tab => tab.label)).toEqual(['Today', 'Customers', 'Capture', 'Messages', 'Profile']);
    expect(tabs.map(tab => new URL(tab.href, from).search)).toEqual(tabs.map(() => '?case=visit-303'));
    expect(tabs.filter(tab => tab.current).map(tab => tab.label)).toEqual(['Profile']);
  });

  it.each([
    ['/tech/case', 'Today'], ['/tech/docs', 'Today'], ['/tech/mask', 'Capture'],
    ['/tech/approve', 'Capture'], ['/tech/close', 'Capture'], ['/tech/device', 'Capture'],
  ])('selects the parent for %s', (path, label) => {
    expect(shellState(app, routes, path, false).tabs.filter(tab => tab.current).map(tab => tab.label)).toEqual([label]);
  });

  it('omits missing routes and hides restricted tabs and the offline queue', () => {
    const partial = new Map(routes);
    partial.delete('/tech/profile');
    const session = { can: (permission?: Permission) => permission === undefined || permission === 'message.send' };
    const { tabs, queueStatus } = shellState({ session, pendingCaseCount: 12 }, partial, '/tech/capture', false);
    expect(tabs).toEqual([{ href: '#/tech/messages', label: 'Messages', current: false }]);
    expect(queueStatus).toBe('');
  });

  it.each([
    [true, null, ''], [false, null, 'Offline · Send queue unavailable'],
    [true, 0, '0 cases waiting to send'], [true, 1, '1 case waiting to send'],
    [false, 123, 'Offline · 123 cases waiting to send'],
  ] as const)('reports queue availability with online=%s and count=%s', (online, pendingCaseCount, expected) => {
    expect(shellState({ ...app, pendingCaseCount }, routes, '/tech/today', online).queueStatus).toBe(expected);
  });
});
