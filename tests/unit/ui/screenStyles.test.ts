import { describe, expect, it } from 'vitest';
import { screenStyleCounts } from './screenStyles';
import { screenStyleExceptions } from './screenStyleExceptions';

const screens = import.meta.glob('/src/screens/**/*.svelte', { query: '?raw', import: 'default', eager: true });

describe('screen design rules', () => {
  it('keeps only the recorded exceptions per screen and rule', () => {
    const actual: Record<string, Record<string, number>> = {};
    for (const [file, source] of Object.entries(screens)) {
      const counts = screenStyleCounts(String(source));
      if (Object.keys(counts).length) actual[file.slice('/src/screens/'.length)] = counts;
    }
    expect(actual, 'Use a UI component for new violations. Lower the exception count when a violation is removed.').toEqual(screenStyleExceptions);
  });

  it('detects native controls, raw colors and visual declarations inside nested rules', () => {
    const counts = screenStyleCounts(`
      <!-- <button> and #abc are examples in a comment -->
      <Button>Open</Button><button>Save</button><input />
      <span style="border: 1px solid #abc" />
      <style>
        @media (max-width: 360px) { span { display: grid; gap: var(--rb-s-2); color: rgb(0 0 0); background: var(--rb-bg); } }
      </style>`);
    expect(counts).toEqual({ 'native-button': 1, 'native-input': 1, 'raw-color': 2, color: 1, background: 1 });
  });
});
