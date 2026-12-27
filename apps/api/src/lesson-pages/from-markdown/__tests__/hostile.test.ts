import { describe, expect, it } from 'vitest';
import { pageFromMarkdown } from '../page.js';

const LENGTH = 100_000;
const LIMIT_MS = 100;
const fill = (part: string, end = '') =>
  part.repeat(Math.ceil(LENGTH / part.length)).slice(0, LENGTH) + end;
const deeper = Array.from({ length: 440 }, (_, at) => `${' '.repeat(at)}- a`).join('\n');

const TEXTS: [string, string][] = [
  ...[
    '*',
    '_',
    '+',
    '[',
    ']',
    '(',
    '>',
    '- ',
    '\\',
    '`',
    '~',
    '<',
    '&',
    '#',
    '!',
    '|',
    ' ',
    '\t',
  ].flatMap<[string, string]>((sign) => [
    [`${sign} alone`, fill(sign)],
    [`${sign} and a word`, fill(sign, 'x')],
    [`a word and ${sign}`, `x${fill(sign)}x`],
  ]),
  ...[
    '*a',
    '*a ',
    ' *a',
    '**a*',
    '_a_',
    '++a',
    '`a',
    '~~a',
    '<a',
    '<a>',
    '<http://',
    '&a',
    '&amp;',
    '[](',
    '[](a',
    '[](<',
    '[](a "',
    "[](a '",
    '[a](https://e.org/)',
    '![](',
    '@[video](',
    '](',
    '[a ',
    '[a table: not shown here, ',
    '[]',
    '[](()',
    '\\\n',
    'a\n',
    'a  \n',
    '- a\n',
    '1. a\n',
    '- a\n\n',
    'a\n\n',
    '- a\n  - b\n',
    '- a\n\n1. b\n\n',
    '> a\n\n',
    '> a\n',
    '> ',
    '1. ',
    '# a\n',
    '\n',
    '- ',
    '-\n',
    '|\n',
    '|-|\n',
    '```\n',
    '[a]: b\n',
    '![](picture:a3f1c2d4-0000-4000-8000-000000000001)\n',
  ].map<[string, string]>((part) => [part, fill(part)]),
  ['lists line by line deeper', deeper],
];

describe('100,000 characters made to be slow', () => {
  pageFromMarkdown(fill('- a\n\n**b** [c](https://e.org/)\n\n'), []);

  it.each(TEXTS)('are read in time: %j', (_, markdown) => {
    // The best of some: the other work of a busy machine is not what is measured.
    let best = Infinity;
    for (let tries = 0; tries < 10 && best >= LIMIT_MS; tries += 1) {
      const before = performance.now();
      pageFromMarkdown(markdown, []);
      best = Math.min(best, performance.now() - before);
    }
    expect(best).toBeLessThan(LIMIT_MS);
  });

  it('are read in time as the old page too', () => {
    const old = [{ type: 'table' }, { type: 'paragraph', content: [{ type: 'text', text: '*' }] }];
    const many = Array.from({ length: 1000 }, () => old).flat();
    const before = performance.now();
    pageFromMarkdown(fill('[a table: not shown here, kept as it is]\n\n'), many);
    expect(performance.now() - before).toBeLessThan(5 * LIMIT_MS);
  });
});
