// Unit tests resolve `svelte` to its server build, while components compile for the client,
// so the client runtime is imported by path to mount them in jsdom.
// @ts-expect-error The client entry has no declaration file of its own; its API is the one declared for `svelte`.
import * as clientRuntime from '../../../node_modules/svelte/src/index-client.js';
import { describe, expect, it, vi } from 'vitest';
import ChangeSummary from '../../../src/ui/ChangeSummary.svelte';
import CompareChart from '../../../src/ui/CompareChart.svelte';
import ConfidenceBar from '../../../src/ui/ConfidenceBar.svelte';
import OptionList from '../../../src/ui/OptionList.svelte';
import StepTimeline from '../../../src/ui/StepTimeline.svelte';

const { flushSync, mount, unmount } = clientRuntime as typeof import('svelte');

const render = (component: any, props: Record<string, unknown>) => {
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(component, { target, props });
  flushSync();
  return { target, destroy: () => { unmount(app); target.remove(); } };
};

describe('K3 StepTimeline', () => {
  it('gives each state a word, shows time instead of the word and marks the running step', () => {
    const { target, destroy } = render(StepTimeline, { label: 'Local AI', items: [
      { id: 'a', title: 'Recognised', state: 'done', time: '10:41', date: 'Today' },
      { id: 'b', title: 'Reading serial', state: 'running' },
      { id: 'c', title: 'Manual', state: 'waiting' },
      { id: 'd', title: 'Stop', state: 'stop' },
    ] });
    const rows = [...target.querySelectorAll('li')];
    expect(rows.map((li) => li.className.split(' ')[0])).toEqual(['done', 'running', 'waiting', 'stop']);
    expect(rows[0].querySelector('.time')?.textContent).toBe('10:41');
    expect(rows[0].querySelector('.date')?.textContent).toBe('Today');
    expect(rows[0].querySelector('.visually-hidden')?.textContent).toBe('Done');
    expect(rows.slice(1).map((li) => li.querySelector('.word')?.textContent)).toEqual(['Running', 'Waiting', 'Stopped']);
    expect(target.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(rows[1].getAttribute('aria-current')).toBe('step');
    destroy();
  });

  it('renders no list for no steps', () => {
    const { target, destroy } = render(StepTimeline, { label: 'Local AI', items: [] });
    expect(target.querySelector('ol')).toBeNull();
    destroy();
  });
});

describe('K6 ConfidenceBar', () => {
  it.each([[0.92, '92%'], [0, '0%'], [1, '100%'], [10 / 12, '83%']])('shows a measured %s as %s with a meter', (value, shown) => {
    const { target, destroy } = render(ConfidenceBar, { label: 'Recheck', value });
    expect(target.querySelector('.value')?.textContent).toBe(shown);
    expect(target.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).toBe(shown.replace('%', ''));
    destroy();
  });

  it.each([null, Number.NaN, -0.1, 1.2, Number.POSITIVE_INFINITY])('does not invent a number for %s', (value) => {
    const { target, destroy } = render(ConfidenceBar, { label: 'Recheck', value });
    expect(target.querySelector('.value')?.textContent).toBe('Not measured');
    expect(target.querySelector('[role="meter"]')).toBeNull();
    destroy();
  });
});

describe('K7 OptionList', () => {
  const options = [
    { value: 'a', title: 'Manual', metric: 'p. 14', best: true, tags: [{ text: 'Cited' }] },
    { value: 'b', title: 'Forum', metric: '+1,240.00 EUR', metricDetail: 'Verify', metricTone: 'attention' },
  ];

  it('marks only the best option, reflects the value and reports a new choice', () => {
    const onchange = vi.fn();
    const { target, destroy } = render(OptionList, { label: 'Sources', options, value: 'a', onchange });
    expect(target.querySelector('legend')?.textContent).toBe('Sources');
    expect([...target.querySelectorAll('.best')].map((el) => el.textContent)).toEqual(['Best']);
    const radios = [...target.querySelectorAll('input[type="radio"]')] as HTMLInputElement[];
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    radios[1].click();
    flushSync();
    expect(onchange).toHaveBeenCalledWith('b');
    expect(target.querySelectorAll('.option.selected')[0].textContent).toContain('Forum');
    expect(target.textContent).toContain('+1,240.00 EUR');
    destroy();
  });

  it('shows no best label when no option is best', () => {
    const { target, destroy } = render(OptionList, { label: 'Sources', options: options.map((o) => ({ ...o, best: false })) });
    expect(target.querySelector('.best')).toBeNull();
    destroy();
  });
});

describe('K8 ChangeSummary', () => {
  it('renders the before and after pair and toned rows', () => {
    const { target, destroy } = render(ChangeSummary, {
      before: { label: 'Read', value: 'ID_REF_99887766554433221100' }, after: { label: 'Nameplate', value: 'HX850-26-0186' },
      rows: [{ label: 'Warranty', value: 'Covered', tone: 'success' }],
    });
    expect([...target.querySelectorAll('.side .value')].map((el) => el.textContent)).toEqual(['ID_REF_99887766554433221100', 'HX850-26-0186']);
    expect(target.querySelector('.side .value')?.classList.contains('long')).toBe(true);
    expect(target.querySelector('dd.success')?.textContent).toBe('Covered');
    expect(target.querySelector('h3')?.textContent).toBe('What changes');
    destroy();
  });

  it('renders rows only without a pair', () => {
    const { target, destroy } = render(ChangeSummary, { title: 'What I save', rows: [{ label: 'Address', value: '12 Example Lane' }] });
    expect(target.querySelector('.pair')).toBeNull();
    expect(target.querySelector('dt')?.textContent).toBe('Address');
    destroy();
  });
});

describe('K5 CompareChart', () => {
  it('scales bars to the largest value, hides missing ones and lists them as No data', () => {
    const { target, destroy } = render(CompareChart, { label: 'Repair time', unit: 'min', points: [
      { label: '1 Dec', predicted: 50, actual: 100 },
      { label: '2 Dec', predicted: 25, actual: null },
    ] });
    const bars = [...target.querySelectorAll('.bar')] as HTMLElement[];
    expect(bars.map((b) => b.style.height)).toEqual(['50%', '100%', '25%', '0%']);
    expect(bars[3].classList.contains('missing')).toBe(true);
    const cells = [...target.querySelectorAll('tbody td')].map((td) => td.textContent);
    expect(cells).toEqual(['50 min', '100 min', '25 min', 'No data']);
    destroy();
  });

  it('draws zero bars for all-zero data and a sentence for no data', () => {
    const zero = render(CompareChart, { label: 'Zero', points: [{ label: 'a', predicted: 0, actual: 0 }] });
    expect([...zero.target.querySelectorAll('.bar')].map((b) => (b as HTMLElement).style.height)).toEqual(['0%', '0%']);
    zero.destroy();
    const empty = render(CompareChart, { label: 'Empty', points: [] });
    expect(empty.target.querySelector('.empty')?.textContent).toBe('No data yet');
    expect(empty.target.querySelector('.plot')).toBeNull();
    empty.destroy();
  });

  it('labels the first, the last and evenly spaced periods only', () => {
    const points = Array.from({ length: 14 }, (_, i) => ({ label: `${i + 1} Dec`, predicted: i, actual: i }));
    const { target, destroy } = render(CompareChart, { label: 'Days', points });
    const shown = [...target.querySelectorAll('.tick:not(.hidden)')].map((t) => t.textContent);
    expect(shown[0]).toBe('1 Dec');
    expect(shown.at(-1)).toBe('14 Dec');
    expect(shown.length).toBeLessThanOrEqual(5);
    destroy();
  });
});
