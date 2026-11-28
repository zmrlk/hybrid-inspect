import { InferenceSource } from 'firebase/ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LocalSpeechUnavailableError, MicrophoneDeniedError, cleanNote, dictateLocally, localSpeechStatus,
  markPrivate, ruleSpans, type SpeechRecognitionCtor, type SpeechRecognitionLike,
} from '../../../../src/ai/note-cleanup/clean';

const NOTE =
  'Halvorn H-200 boiler at the bakery, error E04 and water dripping under the heat exchanger. ' +
  'Owner Marta Kowalczyk, call her on 0612 345 678 before Thursday, or marta.k@example.test.';

function fakeModel(answer: object | string, source: string = InferenceSource.ON_DEVICE) {
  const generateContent = vi.fn(async () => ({
    response: { inferenceSource: source, text: () => (typeof answer === 'string' ? answer : JSON.stringify(answer)) },
  }));
  return { model: () => ({ generateContent }) as never, generateContent };
}

describe('cleanNote', () => {
  it('keeps the fictional symptom and drops the name and number from the card', async () => {
    const { model } = fakeModel({
      symptom: 'Error E04 and water dripping under the heat exchanger; owner Marta Kowalczyk.',
      private: [{ kind: 'name', text: 'Marta Kowalczyk' }],
    });
    const result = await cleanNote(NOTE, { model });
    expect(result.origin).toBe('on_device');
    expect(result.modelError).toBeNull();
    expect(result.symptom).toContain('E04');
    expect(result.symptom).toContain('water dripping');
    for (const out of [result.symptom!, result.marked]) {
      expect(out).not.toMatch(/Marta|Kowalczyk|0612|345 678|example\.test/);
    }
    expect(result.marked).toContain('[name]');
    expect(result.marked).toContain('[phone]');
    expect(result.marked).toContain('[email]');
    expect(result.spans.map((s) => NOTE.slice(s.start, s.end))).toEqual(
      expect.arrayContaining(['Marta Kowalczyk', '0612 345 678', 'marta.k@example.test.']),
    );
  });

  it('removes from the symptom a name only the model recognised', async () => {
    const note = 'Jonas said the pump hums at night, pressure drops to 0.8 bar.';
    const { model } = fakeModel({ symptom: 'Jonas reports the pump hums at night; pressure drops to 0.8 bar.', private: [{ kind: 'name', text: 'Jonas' }] });
    const result = await cleanNote(note, { model });
    expect(result.symptom).toBe('[name] reports the pump hums at night; pressure drops to 0.8 bar.');
    expect(result.marked.startsWith('[name] said')).toBe(true);
  });

  it('removes a phone number the model copied into the symptom even if it did not list it', async () => {
    const { model } = fakeModel({ symptom: 'No heat, call 0612 345 678.', private: [] });
    const result = await cleanNote('No heat, call 0612 345 678.', { model });
    expect(result.symptom).toBe('No heat, call [phone].');
  });

  it('returns a null symptom when the note has no fault', async () => {
    const { model } = fakeModel({ symptom: 'null', private: [] });
    expect((await cleanNote('Visit booked.', { model })).symptom).toBeNull();
  });

  it('falls back to code rules, labelled manual, without the local model', async () => {
    const result = await cleanNote(NOTE, { model: () => { throw new Error('no LanguageModel'); } });
    expect(result.origin).toBe('manual');
    expect(result.modelError).toBe('no LanguageModel');
    expect(result.symptom).not.toMatch(/Marta|Kowalczyk|0612|example\.test/);
    expect(result.symptom).toContain('E04');
  });

  it('never shows a cloud answer as local: a non on-device source falls back to rules', async () => {
    const { model } = fakeModel({ symptom: 'leak', private: [] }, InferenceSource.IN_CLOUD);
    const result = await cleanNote(NOTE, { model });
    expect(result.origin).toBe('manual');
    expect(result.modelError).toMatch(/on-device/);
  });

  it('falls back on invalid model output', async () => {
    const { model } = fakeModel('not json');
    expect((await cleanNote(NOTE, { model })).origin).toBe('manual');
  });

  it('does not call the model for an empty note', async () => {
    const { model, generateContent } = fakeModel({ symptom: null, private: [] });
    expect((await cleanNote('  ', { model })).symptom).toBeNull();
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('runs through the ONLY_ON_DEVICE guard by default, which refuses without LanguageModel', async () => {
    const result = await cleanNote(NOTE);
    expect(result.origin).toBe('manual');
    expect(result.modelError).toMatch(/LanguageModel/);
  });
});

describe('ruleSpans', () => {
  it('keeps error codes, readings and short model numbers', () => {
    expect(ruleSpans('Error E04, 1.5 bar, model HX-2200, 230 V')).toEqual([]);
  });

  it('finds titles, cue words, addresses and emails', () => {
    const text = 'Ask for Mrs Lindqvist at 14 Harbour Road, mail ops@example.test';
    const found = ruleSpans(text).map((s) => [s.kind, text.slice(s.start, s.end)]);
    expect(found).toEqual([
      ['name', 'Mrs Lindqvist'],
      ['address', '14 Harbour Road'],
      ['email', 'ops@example.test'],
    ]);
  });
});

describe('rules without the model (boundary note from the live probe)', () => {
  it('hides a customer who shares the brand name, a relative and a split phone number', async () => {
    const note = 'Grace Halvorn says her Halvorn H-200 shows E09 after the power cut and the fan rattles. Her son Piotr picks up on 0790 111 222.';
    const result = await cleanNote(note, { model: () => { throw new Error('no LanguageModel'); } });
    expect(result.symptom).toContain('E09');
    expect(result.symptom).toContain('Halvorn H-200');
    expect(result.symptom).not.toMatch(/Grace|Piotr|0790|111 222/);
  });
});

describe('markPrivate', () => {
  it('applies a fragment the technician marked to the marked note and the symptom', async () => {
    const note = 'Leak at Oskar place, gasket worn.';
    const { model } = fakeModel({ symptom: 'Leak at Oskar place, gasket worn.', private: [] });
    const first = await cleanNote(note, { model });
    const start = note.indexOf('Oskar');
    const next = markPrivate(note, first, { start, end: start + 5, kind: 'name' });
    expect(next.marked).toBe('Leak at [name] place, gasket worn.');
    expect(next.symptom).toBe('Leak at [name] place, gasket worn.');
    expect(next.spans[0].source).toBe('technician');
  });
});

class FakeRecognition implements SpeechRecognitionLike {
  static last: FakeRecognition;
  static local = true;
  lang = '';
  continuous = false;
  interimResults = true;
  declare processLocally?: boolean;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onerror: SpeechRecognitionLike['onerror'] = null;
  onend: SpeechRecognitionLike['onend'] = null;
  started = false;
  constructor() {
    if (FakeRecognition.local) this.processLocally = false;
    FakeRecognition.last = this;
  }
  static available = vi.fn(async () => 'available' as const);
  start() { this.started = true; }
  stop() { this.onend?.(); }
  abort() { this.onerror?.({ error: 'aborted' }); this.onend?.(); }
  say(text: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
  }
}
const Ctor = FakeRecognition as unknown as SpeechRecognitionCtor;

describe('localSpeechStatus', () => {
  afterEach(() => { FakeRecognition.local = true; });

  it('is unavailable without the static on-device check, e.g. webkitSpeechRecognition only', async () => {
    expect(await localSpeechStatus('en-US', undefined)).toBe('unavailable');
    expect(await localSpeechStatus('en-US', class {} as never)).toBe('unavailable');
  });

  it('asks the browser with processLocally', async () => {
    expect(await localSpeechStatus('en-US', Ctor)).toBe('available');
    expect(FakeRecognition.available).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
  });

  it('gives up on an answer that never comes', async () => {
    vi.useFakeTimers();
    try {
      const pending = localSpeechStatus('en-US', { available: () => new Promise(() => {}) } as never, 5000);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await pending).toBe('unavailable');
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a synchronous exception, a rejection and an unknown answer as unavailable', async () => {
    expect(await localSpeechStatus('en-US', { available: () => { throw new Error('boom'); } } as never)).toBe('unavailable');
    expect(await localSpeechStatus('en-US', { available: async () => { throw new Error('boom'); } } as never)).toBe('unavailable');
    expect(await localSpeechStatus('en-US', { available: () => 'yes' } as never)).toBe('unavailable');
    expect(await localSpeechStatus('en-US', { available: 'available' } as never)).toBe('unavailable');
  });

  it('never calls the native check in the headless shell, where it crashes the renderer', async () => {
    // A bound function stringifies as native code, like the browser's own API.
    const spy = vi.fn(async () => 'available');
    const available = ((...args: unknown[]) => spy(...(args as []))).bind(null);
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { brands: [{ brand: 'HeadlessChrome' }, { brand: 'Chromium' }] } });
    try {
      expect(await localSpeechStatus('en-US', { available } as never)).toBe('unavailable');
      expect(spy).not.toHaveBeenCalled();
      expect(await localSpeechStatus('en-US', Ctor)).toBe('available');
    } finally {
      delete (navigator as { userAgentData?: unknown }).userAgentData;
    }
  });

  it('still checks in headless Google Chrome', async () => {
    Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { brands: [{ brand: 'Google Chrome' }, { brand: 'Chromium' }] } });
    try {
      expect(await localSpeechStatus('en-US', Ctor)).toBe('available');
    } finally {
      delete (navigator as { userAgentData?: unknown }).userAgentData;
    }
  });
});

describe('dictateLocally', () => {
  afterEach(() => { FakeRecognition.local = true; });

  it('forces local processing and returns the final transcript', async () => {
    const d = dictateLocally('en-US', Ctor);
    expect(FakeRecognition.last.processLocally).toBe(true);
    expect(FakeRecognition.last.started).toBe(true);
    FakeRecognition.last.say('Boiler shows E04');
    d.stop();
    expect(await d.text).toBe('Boiler shows E04');
  });

  it('discards everything when dictation is interrupted', async () => {
    const d = dictateLocally('en-US', Ctor);
    FakeRecognition.last.say('Owner Marta, 0612 345 678');
    d.abort();
    expect(await d.text).toBe('');
  });

  it('refuses a recogniser that cannot be forced to run locally', () => {
    FakeRecognition.local = false;
    expect(() => dictateLocally('en-US', Ctor)).toThrow(LocalSpeechUnavailableError);
  });

  it('reports a denied microphone so the screen can show the text field', async () => {
    const d = dictateLocally('en-US', Ctor);
    FakeRecognition.last.onerror?.({ error: 'not-allowed' });
    FakeRecognition.last.onend?.();
    await expect(d.text).rejects.toBeInstanceOf(MicrophoneDeniedError);
  });
});
