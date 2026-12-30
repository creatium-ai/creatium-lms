import { MAX_PAGE_LENGTH, MAX_PAGE_PICTURES, MAX_PAGE_VIDEOS } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { pageFromMarkdown } from '../page.js';
import { problemsOf } from './read.js';

const PICTURE = 'picture:a3f1c2d4-0000-4000-8000-000000000001';
const times = (count: number, block: string) => Array.from({ length: count }, () => block);

describe('what a page has no place for', () => {
  it.each<[string, string, number, RegExp]>([
    ['a table', 'a\n\n| a | b |\n|---|:-:|\n| 1 | 2 |', 3, /table can't be written/],
    ['a table without edges', 'a | b\n--- | ---\n1 | 2', 1, /table can't be written/],
    ['a table in a list', '- a\n\n  | a |\n  |---|', 3, /table can't be written/],
    ['a block of code', 'a\n\n```js\nx = 1\n```\n\nb', 3, /Code can't be written/],
    ['code that never ends', 'a\n\n~~~\nx\n\ny', 3, /Code can't be written/],
    ['code by its indent', 'a\n\n    x = 1', 3, /Code can't be written/],
    ['code in a line', 'a\nuse `x` here', 2, /Code can't be written/],
    ['HTML', 'a\n\n<div class="x">b</div>', 3, /no place for HTML/],
    ['an HTML break', 'a<br>b', 1, /no place for HTML/],
    ['a remark in HTML', '<!-- a -->', 1, /no place for HTML/],
    ['words struck out', 'a ~~b~~', 1, /can't be struck out/],
    ['a picture from the web', '![a](https://e.org/a.png)', 1, /A picture can only be/],
    ['a picture in a line', `a ![b](${PICTURE}) c`, 1, /line of its own/],
    ['a picture in a list', `- a\n- ![b](${PICTURE})`, 2, /list holds only/],
    ['a picture with a wrong id', '![a](picture:12)', 1, /A picture can only be/],
    ['a long picture description', `![${'a'.repeat(301)}](${PICTURE})`, 1, /300 characters/],
    ['a video in a line', 'see @[video](https://e.org/v)', 1, /line of its own/],
    ['a video that is not https', '@[video](http://e.org/v)', 1, /full https address/],
    ['a heading in a list', '1. a\n\n   ## b', 3, /list holds only/],
    ['a quote in a list', '- a\n\n  > b', 3, /list holds only/],
    ['a line in a list', '- a\n\n  ***', 3, /list holds only/],
    ['a list in a quote', '> a\n> - b', 2, /quote holds only/],
    ['a quote in a quote', '> a\n>> b', 2, /quote holds only/],
    [
      'a list that is too deep',
      '- 1\n  - 2\n    - 3\n      - 4\n        - 5\n          - 6',
      6,
      /5 deep/,
    ],
    ['a list from another number', 'a\n\n3. b\n4. c', 3, /starts at 1/],
    ['a year at the start', '2024. It was good', 1, /starts at 1/],
    ['an underlined heading', 'a\n===', 2, /underlin/],
    ['a line right under words', 'a\n---', 2, /underlin/],
    ['an address below the text', 'see [a][1]\n\n[1]: https://e.org/', 3, /in the link itself/],
    ['a footnote', 'a[^1]\n\n[^1]: b', 3, /in the link itself/],
    ['a link with a title', '[a](https://e.org/ "b")', 1, /title/],
    ['a link without words', 'a\n[](https://e.org/)', 2, /words between/],
    ['the first level beside the second', 'a\n\n# b\n\n## c', 3, /first level/],
    ['a character no database keeps', 'a\n\nb\0', 3, /character/],
    ['half a character', 'a\ud83d', 1, /character/],
  ])('%s', (_, markdown, line, said) => {
    const problems = problemsOf(markdown);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(said);
    expect(problems[0].startsWith(`Line ${line}: `)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'java&#115;cript:alert(1)',
    'data:text/html,x',
    'vbscript:x',
    '//e.org/',
    '/courses',
    '#part',
    'mailto:a@e.org',
    'https://name:word@e.org/',
    '',
  ])('a link to %j', (address) => {
    expect(problemsOf(`[a](${address})`)[0]).toMatch(/^Line 1: A link needs a full http/);
    expect(problemsOf(`[a](<${address}>)`)[0]).toMatch(/^Line 1: A link needs a full http/);
  });

  it('a link to an address with a space in it', () => {
    expect(problemsOf('[a](https://e.org/a b)')[0]).toMatch(/A link needs a full http/);
  });

  it('counts lines within a fence and with Windows line ends as they were sent', () => {
    expect(problemsOf('```\r\na\r\n\r\n<br>\r\n```')[0]).toMatch(/^Line 4: /);
  });
});

describe('how much is said', () => {
  it('names ten problems in the order of the lines, then how many more there are', () => {
    const problems = problemsOf(times(14, 'a <br>').join('\n\n'));
    expect(problems).toHaveLength(11);
    expect(problems[1]).toMatch(/^Line 3: /);
    expect(problems[10]).toBe('and 4 more');
  });

  it('says one thing once for each line', () => {
    expect(problemsOf('`a` `b` `c`')).toHaveLength(1);
  });
});

describe('the limits of a page', () => {
  it.each<[string, string[], number, RegExp]>([
    ['pictures', times(MAX_PAGE_PICTURES + 1, `![](${PICTURE})`), 101, /50 pictures/],
    ['videos', times(MAX_PAGE_VIDEOS + 1, '@[video](https://e.org/)'), 41, /20 videos/],
    ['length', times(250, 'a'.repeat(1000)), 367, /too long/],
  ])('%s', (_, blocks, line, said) => {
    const problems = problemsOf(blocks.join('\n\n'));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(said);
    expect(Math.abs(Number(/\d+/.exec(problems[0])?.[0]) - line)).toBeLessThanOrEqual(20);
  });

  it('takes as many as there may be', () => {
    const most = times(MAX_PAGE_PICTURES, `![](${PICTURE})`).join('\n\n');
    expect(pageFromMarkdown(most, []).ok).toBe(true);
  });

  it('counts the parts that are put back', () => {
    const table = { type: 'table', words: 'a'.repeat(MAX_PAGE_LENGTH) };
    const note = '[a table: not shown here, kept as it is]';
    expect(problemsOf(`a\n\n${note}`, [table])[0]).toMatch(/^Line 3: .*too long/);
  });
});
