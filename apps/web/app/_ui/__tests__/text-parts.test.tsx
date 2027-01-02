import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LinkedText } from '../LinkedText';
import { beginning, textParts } from '../text-parts';

afterEach(cleanup);
const links = (text: string) =>
  textParts(text).flatMap(({ text: shown, href }) => (href === undefined ? [] : [[shown, href]]));

describe('the addresses in a plain text', () => {
  it.each([
    ['See https://example.test/a.', 'https://example.test/a'],
    ['(https://example.test/a)', 'https://example.test/a'],
    ['https://example.test/a_(b), then', 'https://example.test/a_(b)'],
    ['http://example.test?x=1&y=2!', 'http://example.test?x=1&y=2'],
    ['Write to mailto:help@example.test?', 'mailto:help@example.test'],
  ])('are links without the sentence around them: %s', (text, shown) => {
    expect(links(text).map(([first]) => first)).toEqual([shown]);
  });

  it.each(
    [0x200b, 0x200f, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0xfeff].map((code) => [
      code.toString(16),
      String.fromCodePoint(code),
    ]),
  )('end at the mark U+%s', (_code, mark) => {
    const text = `See https://example.test/a${mark}b/c and more`;
    expect(links(text)).toEqual([['https://example.test/a', 'https://example.test/a']]);
    expect(
      textParts(text)
        .map((part) => part.text)
        .join(''),
    ).toBe(text);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.test/a',
    'https://',
    'https://bank.test@example.test/',
    'https://:bank.test@example.test/',
    'nothttps://example.test',
    'example.test',
  ])('are no links when they are of another kind: %s', (text) => {
    expect(links(text)).toEqual([]);
  });

  it('are found at once in a text that is made to be slow', () => {
    const text = `https://example.test/${'.'.repeat(1300)}a${')'.repeat(600)}`;
    const start = performance.now();
    expect(links(text).map(([first]) => first)).toEqual([text.replace(/\)+$/, '')]);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('leave every character of the text in its place', () => {
    const text = 'One https://example.test/a, two\nmailto:a@example.test. <b>Three</b>';
    expect(
      textParts(text)
        .map((part) => part.text)
        .join(''),
    ).toBe(text);
  });

  it('are drawn as links to a new tab, and tags as text', () => {
    const { container } = render(
      <LinkedText parts={textParts('<img src=x onerror=alert(1)> https://example.test/a')} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.test/a');
    expect(link?.dir).toBe('ltr');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toContain('noopener');
  });
});

describe('the beginning of a text', () => {
  it('is all of a short one', () => {
    expect(beginning('Short.', 10)).toEqual({ parts: [{ text: 'Short.' }], isWhole: true });
  });

  it('ends at a word', () => {
    expect(beginning('One two three', 9)).toEqual({
      parts: [{ text: 'One two…' }],
      isWhole: false,
    });
  });

  it('is cut anywhere where a language has no spaces, but not through an emoji', () => {
    const japanese = '新しいレッスンがあります。'.repeat(30);
    expect(beginning(japanese, 280).parts).toEqual([{ text: `${japanese.slice(0, 280)}…` }]);
    const smiles = '😀'.repeat(70);
    expect(beginning(smiles, 101).parts).toEqual([{ text: `${'😀'.repeat(50)}…` }]);
  });

  it('never cuts an address in two', () => {
    const { parts } = beginning('See https://example.test/a/long/one', 20);
    expect(parts.some(({ href }) => href !== undefined)).toBe(false);
  });
});
