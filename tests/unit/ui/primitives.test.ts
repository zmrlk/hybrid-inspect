// Unit tests resolve `svelte` to its server build, while components compile for the client,
// so the client runtime is imported by path to mount them in jsdom.
// @ts-expect-error The client entry has no declaration file of its own; its API is the one declared for `svelte`.
import * as clientRuntime from '../../../node_modules/svelte/src/index-client.js';
import { describe, expect, it } from 'vitest';
import Badge from '../../../src/ui/Badge.svelte';
import Button from '../../../src/ui/Button.svelte';
import Stepper from '../../../src/ui/Stepper.svelte';

const { createRawSnippet, flushSync, mount, unmount } = clientRuntime as typeof import('svelte');

const html = (component: any, props: Record<string, unknown>) => {
  const el = document.createElement('div');
  const app = mount(component, { target: el, props });
  flushSync();
  const copy = el.cloneNode(true) as HTMLElement;
  unmount(app);
  return copy;
};
const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

describe('UI primitives', () => {
  it('names the AI source from the origin only', () => {
    expect(html(Badge, { origin: 'on_device', detail: '0 bytes sent' }).textContent).toContain('On device · 0 bytes sent');
    expect(html(Badge, { origin: 'in_cloud' }).textContent?.trim()).toBe('Cloud');
  });

  it('marks exactly the current step for assistive technology', () => {
    const steps = ['Arrive', 'Capture', 'Check'].map((label, i) => ({ label, state: i === 0 ? 'done' : i === 1 ? 'current' : 'todo' }));
    const el = html(Stepper, { steps });
    const current = el.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('Capture');
    expect(el.querySelectorAll('li')).toHaveLength(3);
  });

  it('renders a disabled action as a disabled button, never a live link', () => {
    const el = html(Button, { href: '#/tech/case', disabled: true, children: text('Start') });
    expect(el.querySelector('a')).toBeNull();
    expect(el.querySelector('button')?.hasAttribute('disabled')).toBe(true);
    expect(html(Button, { href: '#/tech/case', children: text('Start') }).querySelector('a')?.getAttribute('href')).toBe('#/tech/case');
  });
});
