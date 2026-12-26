import { describe, expect, it } from 'vitest';
import { cleanDocument, cleanSaved } from '../clean.js';

const OWN = 'paula@corp.test';
const TEXT = 'Ask otto@corp.test about /scorm/play/launch-id.';
const CLEAN = 'Ask [left out] about /scorm/play/-.';

function document(bytes: Buffer, type = 'application/octet-stream') {
  return cleanDocument({ content: bytes.toString('base64'), content_type: type }, OWN);
}

describe('documents saved by a lesson', () => {
  it.each([
    ['UTF-8', Buffer.from(TEXT)],
    ['little-endian UTF-16', Buffer.from(`\ufeff${TEXT}`, 'utf16le')],
    ['big-endian UTF-16', Buffer.from(`\ufeff${TEXT}`, 'utf16le').swap16()],
  ] as const)('cleans %s even when the lesson gave no text type', (_, bytes) => {
    const row = document(bytes);
    expect(row.content).toBe(CLEAN);
    expect(row).not.toHaveProperty('content_base64');
  });

  it.each([
    [0, 65],
    [0xc3, 0x28],
  ])('keeps binary bytes under a text type (%i, %i)', (a, b) => {
    const bytes = Buffer.from([a, b]);
    const row = document(bytes, 'text/plain');
    expect(row.content).toBeUndefined();
    expect(row.content_base64).toBe(bytes.toString('base64'));
  });
});

describe('addresses in saved text', () => {
  it.each(['/', '\\/', '%2F', '%252f'])('cleans every launch path with %s', (slash) => {
    for (const path of ['scorm/play', 'scorm/fetch', 'cmi5/play', 'cmi5/fetch']) {
      const start = ['https:', '', 'x', ...path.split('/'), ''].join(slash);
      expect(cleanSaved(`${start}abc_1-Z${slash}index`, OWN)).toBe(`${start}-${slash}index`);
    }
  });

  it.each([
    ['Paula%40corp.test', OWN],
    ['paula@corp.test', 'Paula@Corp.Test'],
    ['"otto k"@corp.test', '"otto k"@corp.test'],
    ['"paula"@corp.test', OWN],
    ['paula@例子.公司', 'paula@例子.公司'],
    ['"otto k"%40corp.भारत', '"otto k"@corp.भारत'],
  ])('leaves %s only in that person’s own data', (shown, email) => {
    expect(cleanSaved(`Ask <${shown}>`, 'else@corp.test')).toBe('Ask <[left out]>');
    expect(cleanSaved(`Ask <${shown}>`, email)).toBe(`Ask <${shown}>`);
  });

  it('still finds an address after a long unbroken prefix', () => {
    const given = `${'x'.repeat(80)}=otto@corp.test`;
    expect(cleanSaved(given, OWN)).not.toContain('otto@corp.test');
  });

  it('keeps the person’s address beside someone else’s in a link', () => {
    const query = '?email=paula%40corp.test&other=otto%40corp.test';
    expect(cleanSaved(query, OWN)).toBe('?email=paula%40corp.test&other=[left out]');
  });

  it('keeps every value when several keys are cleaned to the same words', () => {
    const saved = { 'a@corp.test': 1, 'b@corp.test': 2, 'c@corp.test': 3, [OWN]: 4 };
    expect(cleanSaved(saved, OWN)).toEqual({
      '[left out]': 1,
      '[left out 2]': 2,
      '[left out 3]': 3,
      [OWN]: 4,
    });
  });
});

it.each(['a', 'a.', '%40', '"', '\\/'])(
  'scans 2 MB of %s with an address at the end',
  (unit) => {
    const long = unit.repeat(Math.floor(2_000_000 / unit.length));
    const result = cleanSaved(`${long} ${TEXT} otto%40corp.test`, OWN) as string;
    expect(result.slice(long.length)).toBe(` ${CLEAN} [left out]`);
    expect(result.startsWith(long)).toBe(true);
  },
  1_000,
);
