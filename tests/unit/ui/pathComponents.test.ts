// Unit tests resolve `svelte` to its server build, while components compile for the client,
// so the client runtime is imported by path to mount them in jsdom.
// @ts-expect-error The client entry has no declaration file of its own; its API is the one declared for `svelte`.
import * as clientRuntime from '../../../node_modules/svelte/src/index-client.js';
import { describe, expect, it, vi } from 'vitest';
import BottomBar from '../../../src/ui/BottomBar.svelte';
import CaseCard from '../../../src/ui/CaseCard.svelte';
import ShortcutTiles from '../../../src/ui/ShortcutTiles.svelte';
import StatTiles from '../../../src/ui/StatTiles.svelte';
import StickyAction from '../../../src/ui/StickyAction.svelte';

const { flushSync, mount, unmount } = clientRuntime as typeof import('svelte');

const render = (component: any, props: Record<string, unknown>) => {
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(component, { target, props });
  flushSync();
  return { target, destroy: () => { unmount(app); target.remove(); } };
};

const card = { caseId: 'C-1', time: '08:30', model: 'Tavmelby AW-9', serial: 'AW9-25-1182', steps: [{ label: 'Arrive', state: 'current' }] };
const tabs = [
  { href: '#/a', label: 'Today', icon: 'home', current: true },
  { href: '#/b', label: 'Messages', icon: 'messages', badge: 2 },
];

describe('K1 CaseCard actions', () => {
  it('renders no action row without actions', () => {
    const { target, destroy } = render(CaseCard, card);
    expect(target.querySelector('.actions')).toBeNull();
    destroy();
  });

  it('renders at most two actions as a link and a button above the card link', () => {
    const onclick = vi.fn();
    const actions = [{ label: 'Start visit', href: '#/x' }, { label: 'Ask network', onclick }, { label: 'Third', href: '#/y' }];
    const { target, destroy } = render(CaseCard, { ...card, href: '#/case', actions });
    const row = target.querySelector('.actions')!;
    expect(row.querySelectorAll('.action')).toHaveLength(2);
    expect(row.querySelector('a')?.getAttribute('href')).toBe('#/x');
    row.querySelector('button')!.click();
    expect(onclick).toHaveBeenCalledOnce();
    expect(target.textContent).not.toContain('Third');
    // The whole-card link follows the actions, so the actions come first in tab order.
    const order = [...target.querySelectorAll('a, button')].map((el) => el.textContent?.trim() || el.getAttribute('aria-label'));
    expect(order.at(-1)).toContain('Open C-1');
    destroy();
  });
});

describe('K2 ShortcutTiles', () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Tile ${i}`, icon: 'plus', href: `#/${i}` }));

  it.each([[2, 2], [4, 4], [5, 3], [6, 3]])('lays %i tiles in %i columns', (count, columns) => {
    const { target, destroy } = render(ShortcutTiles, { label: 'Start', items: items(count) });
    expect((target.querySelector('nav') as HTMLElement).style.getPropertyValue('--columns')).toBe(String(columns));
    destroy();
  });

  it('names counts, hides zero and disables a tile as a button', () => {
    const { target, destroy } = render(ShortcutTiles, { label: 'Start', items: [
      { label: 'Manual', icon: 'book', href: '#/m', count: 128 },
      { label: 'Payment', icon: 'clock', href: '#/p', count: 0 },
      { label: 'Log', icon: 'terminal', href: '#/l', disabled: true },
    ] });
    const [manual, payment] = target.querySelectorAll('a');
    expect(manual.querySelector('.name')?.textContent).toBe('Manual, 128');
    expect(manual.querySelector('.count')?.textContent).toBe('128');
    expect(payment.querySelector('.count')).toBeNull();
    expect(payment.querySelector('.name')?.textContent).toBe('Payment');
    const log = target.querySelector('button')!;
    expect(log.disabled).toBe(true);
    expect(log.textContent).toContain('Log');
    destroy();
  });
});

describe('K4 StatTiles', () => {
  it('shows "No data" for an unknown value, never zero, and keeps formatted values whole', () => {
    const { target, destroy } = render(StatTiles, { label: 'Customer', items: [
      { label: 'Unpaid', value: '12,480.00 EUR', icon: 'clock', tone: 'stop' },
      { label: 'Last payment', value: null, icon: 'check' },
    ] });
    const values = [...target.querySelectorAll('.value')].map((el) => el.textContent);
    expect(values).toEqual(['12,480.00 EUR', 'No data']);
    expect(target.querySelector('.value.empty')?.textContent).toBe('No data');
    expect(target.querySelector('.chip.stop')).not.toBeNull();
    expect(target.querySelector('ul')?.getAttribute('aria-label')).toBe('Customer');
    destroy();
  });
});

describe('K9 StickyAction', () => {
  it('renders one primary button, a note and a link as the secondary', () => {
    const onclick = vi.fn();
    const { target, destroy } = render(StickyAction, { label: 'Save customer', onclick, note: 'Stays on this phone.', secondary: { label: 'Save draft', href: '#/d' } });
    expect(target.querySelectorAll('.primary')).toHaveLength(1);
    expect(target.querySelector('.link')?.textContent).toContain('Save draft');
    expect(target.querySelector('.note')?.textContent).toBe('Stays on this phone.');
    (target.querySelector('.primary') as HTMLButtonElement).click();
    expect(onclick).toHaveBeenCalledOnce();
    expect(target.querySelector('.sticky')?.classList.contains('nav')).toBe(true);
    destroy();
  });

  it('disables the action and sticks to the very bottom without navigation', () => {
    const { target, destroy } = render(StickyAction, { label: 'Send claim', disabled: true, nav: false, note: 'Mask first.' });
    expect((target.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect(target.querySelector('.note')?.textContent).toBe('Mask first.');
    expect(target.querySelector('.sticky')?.classList.contains('nav')).toBe(false);
    destroy();
  });
});

describe('K10 BottomBar floating', () => {
  it('keeps the bar variant by default and adds the floating class on request', () => {
    const bar = render(BottomBar, { label: 'Tabs', items: tabs, capture: { href: '#/c', label: 'Capture' } });
    expect(bar.target.querySelector('nav')?.classList.contains('floating')).toBe(false);
    bar.destroy();
    const floating = render(BottomBar, { label: 'Tabs', items: tabs, capture: { href: '#/c', label: 'Capture' }, variant: 'floating' });
    const nav = floating.target.querySelector('nav')!;
    expect(nav.classList.contains('floating')).toBe(true);
    expect([...nav.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual(['Today', 'Capture', 'Messages 2']);
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toContain('Today');
    floating.destroy();
  });
});
