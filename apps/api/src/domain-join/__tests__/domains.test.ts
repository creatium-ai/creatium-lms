import { expect, it } from 'vitest';
import { approvedDomains, workAddress } from '../domains.js';

it('normalizes the domain and full address the same way, including international names', () => {
  expect(approvedDomains(['  BÜCHER.Example ', '例子.测试'])).toEqual([
    'xn--bcher-kva.example',
    'xn--fsqu00a.xn--0zwm56d',
  ]);
  expect(workAddress("  Pat.O'Brien@BÜCHER.EXAMPLE ")).toBe("pat.o'brien@xn--bcher-kva.example");
  expect(workAddress('A@例子.测试')).toBe('a@xn--fsqu00a.xn--0zwm56d');
  expect(workAddress('A@team.example.test')).toBe('a@team.example.test');
});

it.each([
  'Gmail.com',
  'YAHOO.co.uk',
  'live.com',
  'outlook.fr',
  'googlemail.com',
  'proton.me',
  'hotmail.com',
  'icloud.com',
  'aol.com',
  'mail.com',
  'gmx.de',
  'yandex.ru',
  'qq.com',
  'yopmail.com',
  'guerrillamail.com',
  'comcast.net',
  'ＧＭＡＩＬ.com',
  'mail.yahoo.com',
])('rejects %s in admin settings without making the public address invalid', (domain) => {
  expect(approvedDomains.bind(null, [domain])).toThrowError(
    expect.objectContaining({ code: 'validation_failed' }),
  );
  expect(workAddress('A@' + domain)).toBe('a@' + domain.normalize('NFKC').toLowerCase());
});

it.each([
  '*.example.test',
  'example.test.',
  'example.test/path',
  'example.test:443',
  '@example.test',
  'foo@bar.org',
  'example..test',
  'exa mple.test',
  'example.test#',
  'foo',
  'xn--.test',
  'localhost',
  'example_t.example',
  '-start.example',
  'end-.example',
  '192.0.2.1',
  '0x7f.1',
  'exa%6dple.test',
  'a'.repeat(64) + '.example',
  ['a'.repeat(60), 'b'.repeat(60), 'c'.repeat(60), 'd'.repeat(61)].join('.'),
])('rejects a malformed domain %s before checking ownership', (domain) => {
  expect(() => approvedDomains([domain])).toThrow();
  expect(workAddress('a@' + domain)).toBeUndefined();
});

it('rejects repeats after normalization and distinct addresses hidden behind a plus tag', () => {
  expect(() => approvedDomains(['BÜCHER.example', 'xn--bcher-kva.example'])).toThrow();
  for (const local of ['a+b', 'a@b', 'ë', 'a..b', '.a', 'a.', '"a"', 'a'.repeat(65), '']) {
    expect(workAddress(local + '@example.org')).toBeUndefined();
  }
});
