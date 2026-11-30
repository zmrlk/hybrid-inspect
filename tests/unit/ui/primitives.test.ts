// Unit tests resolve `svelte` to its server build, while components compile for the client,
// so the client runtime is imported by path to mount them in jsdom.
// @ts-expect-error The client entry has no declaration file of its own; its API is the one declared for `svelte`.
import * as clientRuntime from '../../../node_modules/svelte/src/index-client.js';
import { describe, expect, it, vi } from 'vitest';
import ActiveCaseBar from '../../../src/ui/ActiveCaseBar.svelte';
import Avatar from '../../../src/ui/Avatar.svelte';
import Highlight from '../../../src/ui/Highlight.svelte';
import Badge from '../../../src/ui/Badge.svelte';
import Card from '../../../src/ui/Card.svelte';
import Button from '../../../src/ui/Button.svelte';
import FilePicker from '../../../src/ui/FilePicker.svelte';
import ListRow from '../../../src/ui/ListRow.svelte';
import Photo from '../../../src/ui/Photo.svelte';
import Text from '../../../src/ui/Text.svelte';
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
  it('opens the hidden file picker from its button and returns the selected file', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    const onpick = vi.fn();
    const app = mount(FilePicker, { target, props: { accept: 'image/png', label: 'Choose file', onpick } });
    try {
      flushSync();
      const input = target.querySelector('input')!;
      expect(input.hidden).toBe(true);
      expect(input.accept).toBe('image/png');
      const open = vi.spyOn(input, 'click');
      target.querySelector('button')!.click();
      expect(open).toHaveBeenCalledOnce();
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onpick).not.toHaveBeenCalled();
      const file = new File(['example'], 'example.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      expect(onpick).toHaveBeenCalledWith(file);
    } finally {
      await unmount(app);
      target.remove();
    }
  });

  it('limits descriptive previews only and keeps numeric text out of the clamp', () => {
    const row = html(ListRow, { lines: 2, title: 'Outdoor fins blocked', meta: 'AW9-25-1182' });
    expect(row.querySelector('.title')?.classList.contains('preview')).toBe(true);
    expect(row.querySelector('.meta')?.classList.contains('preview')).toBe(false);
    expect(row.textContent).toContain('AW9-25-1182');
  });

  it('preserves the semantic title and the overlay within the stage photo', () => {
    expect(html(Text, { as: 'h2', variant: 'eyebrow', children: text('Case activity') }).querySelector('h2')?.textContent).toBe('Case activity');
    const photo = html(Photo, { src: '/demo/example.png', alt: 'Device', width: 240, stage: true, children: text('Mask') });
    expect(photo.querySelector('.stage > img')?.getAttribute('alt')).toBe('Device');
    expect(photo.querySelector('.stage')?.textContent).toContain('Mask');
  });
  it('lets the caller name the active case link while preserving its destination and visible text', () => {
    const el = html(ActiveCaseBar, { caseId: 'C-2291', model: 'BRV-8', href: '#/tech/case', label: 'Resume case C-2291' });
    const link = el.querySelector('a');
    expect(link?.getAttribute('aria-label')).toBe('Resume case C-2291');
    expect(link?.getAttribute('href')).toBe('#/tech/case');
    expect(link?.textContent).toContain('Active · C-2291 · BRV-8');
    expect(link?.textContent).toContain('Resume →');
  });

  it('exposes only the selected card as current', () => {
    for (const selected of [true, false, undefined]) {
      const card = html(Card, { selected, label: 'Case activity', children: text('C-2284') }).querySelector('section')!;
      expect(card.getAttribute('aria-current')).toBe(selected ? 'true' : null);
      expect(card.getAttribute('aria-label')).toBe('Case activity');
    }
  });

  it('names the AI source from the origin only', () => {
    expect(html(Badge, { origin: 'on_device', detail: '0 bytes sent' }).textContent).toContain('On device · 0 bytes sent');
    expect(html(Badge, { origin: 'in_cloud' }).textContent?.trim()).toBe('In the cloud');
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

  it('keeps an icon link named by its visible text', () => {
    const link = html(Button, { variant: 'link', icon: 'camera', href: '#/tech/capture', children: text('Photo') }).querySelector('a')!;
    expect(link.getAttribute('href')).toBe('#/tech/capture');
    expect(link.textContent).toBe('Photo');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the list thumbnail description and entire inventory count', () => {
    const row = html(ListRow, { image: { src: '/demo/example.png', alt: 'Device photo' }, title: 'Drain heater cable',
      trailing: text('12 pcs'), trailingStrong: true });
    expect(row.querySelector('img')?.getAttribute('alt')).toBe('Device photo');
    expect(row.querySelector('.trail.strong')?.textContent).toBe('12 pcs');
  });

  it('renders avatar initials, an optional portrait and semantic highlighted text', () => {
    expect(html(Avatar, { initials: 'SR', size: 'lg' }).textContent?.trim()).toBe('SR');
    expect(html(Avatar, { initials: 'SR', src: '/demo/portrait.png' }).querySelector('img')?.alt).toBe('SR');
    expect(html(Highlight, { children: text('on the device') }).querySelector('mark')?.textContent).toBe('on the device');
  });
});
