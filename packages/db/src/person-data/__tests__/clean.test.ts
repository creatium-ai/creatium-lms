import { describe, expect, it } from 'vitest';
import { cleanSaved } from '../clean.js';
import { cleanDocument } from '../clean-document.js';
import { PERSON_TABLES } from '../person-tables.js';
import { PRIOR_LEARNING_TABLES } from '../prior-learning-tables.js';
import { REPORT_TABLES } from '../report-tables.js';
import { SKILL_PLAN_TABLES } from '../skill-plan-tables.js';

const OWN = 'paula@corp.test';
const TEXT = 'Ask otto@corp.test about /scorm/play/launch-id.';
const CLEAN = 'Ask [left out] about /scorm/play/-.';

function document(bytes: Buffer, type = 'application/octet-stream') {
  return cleanDocument({ content: bytes.toString('base64'), content_type: type }, OWN);
}

/** A PDF names its author in plain bytes. */
const pdfBy = (author: string | Buffer) =>
  Buffer.concat([
    Buffer.from('%PDF-1.4\n\xff\xfe\n<< /Author (', 'latin1'),
    Buffer.from(author),
    Buffer.from(') >>'),
  ]);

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

  const wide = Buffer.from(TEXT, 'utf16le');
  it.each([
    ['text/plain;charset=utf-16le', wide],
    ['text/plain; charset="UTF-16BE"', Buffer.from(wide).swap16()],
    ['application/json; charset=utf-16', wide],
    ['text/plain; charset=windows-1252', Buffer.from(TEXT, 'latin1')],
    ['text/plain; charset=utf-16le', Buffer.from(`\ufeff${TEXT}`, 'utf16le')],
    // Called UTF-16, and is none.
    ['text/plain; charset=utf-16be', Buffer.from(TEXT)],
  ])('reads %s', (type, bytes) => {
    expect(document(bytes, type).content).toBe(CLEAN);
  });

  it('keeps the letters of a declared charset', () => {
    const row = document(
      Buffer.from('José and otto@corp.test', 'latin1'),
      'text/plain;charset=latin1',
    );
    expect(row.content).toBe('José and [left out]');
  });

  it.each([
    ['UTF-16 without a word of it', 'application/octet-stream', wide],
    ['UTF-16 that is called UTF-8', 'text/plain; charset=utf-8', wide],
    ['a charset nobody knows', 'text/plain; charset=x-old', Buffer.from('Jos\xe9', 'latin1')],
    ['letters of an old charset', 'text/plain', Buffer.from('José, otto@corp.test', 'latin1')],
    ['a picture with an address', 'image/jpeg', Buffer.from('\xff\0by otto@corp.test\0', 'latin1')],
    [
      'a PDF with a one-letter name',
      'application/pdf',
      Buffer.from('\xffj@corp.test\xff', 'latin1'),
    ],
    ['a PDF with a one-letter domain', 'application/pdf', pdfBy('otto@x.test')],
    ['a PDF with one letter in both', 'application/pdf', pdfBy('j@x.test')],
    ['a PDF with a UTF-16 author', 'application/pdf', pdfBy(Buffer.from('otto@x.test', 'utf16le'))],
    ['a file with a launch address', 'application/pdf', Buffer.from('\xff/cmi5/play/id', 'latin1')],
  ])('leaves out %s, as nothing can be taken out of it', (_, type, bytes) => {
    const row = document(bytes, type);
    expect(row.content).toBe('[left out]');
    expect(row).not.toHaveProperty('content_base64');
  });

  it.each([
    ['picture', 'image/jpeg', Buffer.from('\xff\0by Paula@corp.test\0', 'latin1')],
    ['PDF', 'application/pdf', pdfBy(OWN)],
    ['PDF after another field', 'application/pdf', Buffer.from(`\xffAuthor\0${OWN}`, 'latin1')],
  ])('keeps a %s with only the person’s own address', (_, type, bytes) => {
    expect(document(bytes, type).content_base64).toBe(bytes.toString('base64'));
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

it.each([
  ['learning_from_elsewhere', ['title', 'issuer', 'link', 'reason']],
  ['files_from_elsewhere', ['title']],
  ['saved_reports', ['name']],
  ['skill_plan_history', ['note', 'courses']],
  ['badges', ['badge', 'for']],
])('takes the addresses of others out of what was typed in %s', (as, typed) => {
  const tables = [
    ...PERSON_TABLES,
    ...PRIOR_LEARNING_TABLES,
    ...REPORT_TABLES,
    ...SKILL_PLAN_TABLES,
  ];
  const clean = tables.find((table) => table.as === as)?.clean;
  const row = Object.fromEntries(typed.map((name) => [name, `${OWN} asked otto@corp.test`]));
  expect(clean?.({ ...row, state: 'waiting' }, OWN)).toEqual({
    ...Object.fromEntries(typed.map((name) => [name, `${OWN} asked [left out]`])),
    state: 'waiting',
  });
  expect(clean?.({ [typed[0]]: null }, OWN)[typed[0]]).toBeNull();
});

it.each(['a', 'a.', '%40', '"', '\\/'])(
  'scans 2 MB of %s with an address at the end',
  (unit) => {
    const long = unit.repeat(Math.floor(2_000_000 / unit.length));
    const result = cleanSaved(`${long} ${TEXT} otto%40corp.test`, OWN) as string;
    expect(result.slice(long.length)).toBe(` ${CLEAN} [left out]`);
    expect(result.startsWith(long)).toBe(true);
  },
  5_000,
);
