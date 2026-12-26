import { describe, expect, it } from 'vitest';
import { NotCaptions, toVtt } from '../to-vtt.js';

const read = (text: string) => toVtt(Buffer.from(text, 'utf8'));
/** The one line of a cue with these words. */
const shown = (words: string) => read(`WEBVTT\n\n00:01.000 --> 00:02.000\n${words}`).split('\n')[3];

/** What the reader says of a file it refuses: the line, or nothing for the file as a whole. */
function refusal(bytes: Uint8Array | string): number | undefined {
  try {
    toVtt(typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : bytes);
  } catch (err) {
    expect(err).toBeInstanceOf(NotCaptions);
    return (err as NotCaptions).line;
  }
  throw new Error('it was taken');
}

describe('a SubRip file', () => {
  it('becomes WebVTT, with its line breaks, accents and hours kept', () => {
    const srt = [
      '\uFEFF1',
      '00:00:01,000 --> 00:00:02,500 X1:40 X2:600',
      '<i>Grüße</i> <font color="#fff">aus Köln</font>',
      '{\\an8}Zweite Zeile',
      '',
      '2',
      '1:02:03,004 --> 1:02:04,000',
      'Ende',
      '',
      '3',
    ].join('\r\n');
    expect(read(srt)).toBe(
      [
        'WEBVTT\n',
        '00:00:01.000 --> 00:00:02.500\n<i>Grüße</i> aus Köln\nZweite Zeile\n',
        '01:02:03.004 --> 01:02:04.000\nEnde\n',
      ].join('\n'),
    );
  });

  it('keeps a long continuation block without passing each line as an argument', () => {
    const lines = 'a\n'.repeat(140_000);
    const file = '1\n00:00:01,000 --> 00:00:02,000\nOne\n\n' + lines;
    expect(read(file)).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOne\n' + lines);
  });

  it('keeps the words after an empty line inside a cue', () => {
    expect(read('1\n00:00:01,000 --> 00:00:02,000\nOne\n\nTwo\n')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nOne\nTwo\n',
    );
  });
});

describe('a WebVTT file', () => {
  it('keeps where a cue stands and drops comments, styles, regions and names', () => {
    const vtt = [
      'WEBVTT - Made by an editor',
      'Kind: captions',
      '',
      'STYLE',
      '::cue { background: url(https://elsewhere.example.test/a.png) }',
      '',
      'NOTE a comment',
      '',
      'intro',
      '00:01.000 --> 00:02.000 line:0 position:20%,line-left align:start region:a onclick:x',
      '<v Ada>Hello</v> <c.loud>there</c>',
    ].join('\n');
    expect(read(vtt)).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 line:0 position:20%,line-left align:start\nHello there\n',
    );
  });
});

describe('what a cue says', () => {
  it.each([
    ['<script>alert(1)</script>', 'alert(1)'],
    ['<img src=x onerror=alert(1)>Hi', 'Hi'],
    ['<b onclick="x">bold</b>', 'bold</b>'],
    ['<B>bold</B>', '<b>bold</b>'],
    ['<scr<b>ipt>x', '&lt;scr<b>ipt&gt;x'],
    ['&lt;script&gt;', '&lt;script&gt;'],
    ['<script', '&lt;script'],
    ['Fish & chips &amp; 3 < 4', 'Fish &amp; chips &amp; 3 &lt; 4'],
    ['a\u0007b\tc', 'a b c'],
  ])('writes %s so that nothing in it can run', (given, safe) => {
    expect(shown(given)).toBe(safe);
  });

  it('stays quick with a file made to be slow', () => {
    const start = performance.now();
    for (const piece of ['<a', '{\\', '&amp', '<1', ' ']) {
      shown(`x${piece.repeat(1_000_000 / piece.length)}y`);
    }
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe('a file that is refused', () => {
  it.each([
    ['nothing', ''],
    ['a header alone', 'WEBVTT\n'],
    ['cues without words', 'WEBVTT\n\n00:01.000 --> 00:02.000\n<i> </i>'],
    ['a zero byte', 'WEBVTT\n\n00:01.000 --> 00:02.000\na\0b'],
    ['Latin-1', Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nGr\xfc\xdfe', 'latin1')],
    ['UTF-16', Buffer.from('\uFEFFWEBVTT\n\n00:01.000 --> 00:02.000\nHi', 'utf16le')],
  ])('is one with %s', (_what, file) => {
    expect(refusal(file)).toBeUndefined();
  });

  it.each([
    ['a web page', '<!doctype html>\n<script>alert(1)</script>', 1],
    ['a time that cannot be', 'WEBVTT\n\n00:61.000 --> 00:62.000\nHi', 3],
    ['an end before its start', 'WEBVTT\n\n00:02.000 --> 00:01.000\nHi', 3],
    [
      'two cues run together',
      '1\n00:00:01,000 --> 00:00:02,000\nA\n2\n00:00:02,000 --> 00:00:03,000\nB',
      5,
    ],
    ['words outside a cue', 'WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n\nlost', 6],
    ['a name of two lines', 'WEBVTT\n\na\nb\n00:01.000 --> 00:02.000\nHi', 3],
  ])('names the line of %s', (_what, file, line) => {
    expect(refusal(file)).toBe(line);
  });
});
