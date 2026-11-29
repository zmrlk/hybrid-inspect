import { describe, expect, it } from 'vitest';
import { hardcodedText } from './hardcodedText';
import { hardcodedTextExceptions } from './hardcodedTextExceptions';

const components = import.meta.glob(['/src/**/*.svelte', '!/src/dev/**'], { query: '?raw', import: 'default', eager: true });
const strict = (file: string) => file.startsWith('/src/ui/') || /^\/src\/screens\/[^/]+\/_shell\//.test(file) || file.startsWith('/src/lib/i18n/');

describe('hard-coded interface text', () => {
  const counts = Object.fromEntries(Object.entries(components).map(([file, source]) => [file, hardcodedText(String(source))]));

  it('keeps UI components, shells and the language switch on the dictionary', () => {
    const offenders = Object.fromEntries(Object.entries(counts).filter(([file, found]) => strict(file) && found.length));
    expect(offenders, 'Add the text to src/lib/i18n/en.ts and pl.ts and render it with t().').toEqual({});
  });

  it('never adds text to a screen beyond its recorded exceptions', () => {
    // TODO(MOJE-570): stage 2 moves screen text to the dictionary and checks every file strictly.
    const grown = Object.entries(hardcodedTextExceptions)
      .filter(([file, allowed]) => (counts[file]?.length ?? 0) > allowed)
      .map(([file, allowed]) => ({ file, allowed, found: counts[file] }));
    expect(grown, 'Move new text to strings.ts with defineStrings() instead of the markup.').toEqual([]);
  });

  it('finds text nodes and text attributes but not expressions, scripts or styles', () => {
    expect(hardcodedText(`
      <script>const label = 'Ignored';</script>
      <!-- Close the sheet -->
      <Sheet title="Pair laptop" aria-label={t('ui.sheet.close')}>
        <p>Loading profile…</p>{t('a.b')} {#if a > b}{x}{/if} · 12
        <span aria-label="{label}, stays on this device"></span>
      </Sheet>
      <style>.a::after { content: 'Ignored'; }</style>`)).toEqual(['Pair laptop', ', stays on this device', 'Loading profile…']);
  });
});
