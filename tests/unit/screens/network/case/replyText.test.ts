import { describe, expect, it } from 'vitest';
import { citationLine, replyLines } from '../../../../../src/screens/network/case/replyText';

describe('network reply lines', () => {
  it('reads back the STOP marker, plain lines and manual citations', () => {
    const text = ['STOP', 'Do not touch the machine.', citationLine('Velqorvex WV-7 service manual', 6, 'Water near the socket: stop work.')].join('\n');
    expect(replyLines(text)).toEqual([
      { kind: 'stop' },
      { kind: 'text', text: 'Do not touch the machine.' },
      { kind: 'citation', title: 'Velqorvex WV-7 service manual', page: 6, quote: 'Water near the socket: stop work.' },
    ]);
  });

  it('keeps free text from a drafted reply as plain lines', () => {
    expect(replyLines('Please send the nameplate · thanks\n\n')).toEqual([{ kind: 'text', text: 'Please send the nameplate · thanks' }]);
  });
});
