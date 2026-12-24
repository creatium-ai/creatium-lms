import { describe, expect, it } from 'vitest';
import { embedAddress, isEmbedCode, MAX_EMBED_LENGTH } from '../embed.js';

const PAGE = 'https://lessons.example.org/video/1?isEmbed=true';
const frame = (src: string): string => `<iframe src="${src}"></iframe>`;

describe('the address in an embed code', () => {
  it.each([
    ['a plain code', frame(PAGE)],
    [
      'a code with everything a site adds',
      `<iframe src="${PAGE}" title="Model" width="800" height="450" frameborder="0" allow="camera; microphone" allowfullscreen></iframe>`,
    ],
    [
      'one in a wrapper',
      `<div style="padding:56%"><IFRAME\n  width=1\n  SRC='${PAGE}'\n></IFRAME></div>`,
    ],
    ['one without quotes', `<iframe src=${PAGE} width=1></iframe>`],
    ['one that was escaped as a whole', `&lt;iframe src=&quot;${PAGE}&quot;&gt;&lt;/iframe&gt;`],
    [
      'an escaped one in a wrapper',
      `&lt;div&gt;&lt;iframe src=&quot;${PAGE}&quot;&gt;&lt;/iframe&gt;&lt;/div&gt;`,
    ],
    ['an escaped one in a wrapper that was not', `<p>&lt;iframe src="${PAGE}"&gt;</p>`],
    ['one that leaves out the scheme', frame(PAGE.replace('https:', ''))],
    ['a data-src before the src', `<iframe data-src="https://other.example.org/" src="${PAGE}">`],
    ['a src in another value', `<iframe title='x src="https://other.example.org/"' src="${PAGE}">`],
    [
      'a second src, as a browser reads it',
      `<iframe src="${PAGE}" src="https://other.example.org/">`,
    ],
  ])('is found in %s', (_name, code) => {
    expect(embedAddress(code)).toBe(PAGE);
  });

  it('is decoded', () => {
    expect(embedAddress(frame('https://lessons.example.org/?a=1&amp;b=2&#38;c=3&#x26;d=4'))).toBe(
      'https://lessons.example.org/?a=1&b=2&c=3&d=4',
    );
  });

  it('keeps an encoded quote inside the address', () => {
    const url = embedAddress(frame('https://lessons.example.org/?a=&quot; onload=&quot;alert(1)'));
    expect(url).toBe('https://lessons.example.org/?a=%22%20onload=%22alert(1)');
  });

  it.each([
    ['a script address', frame('javascript:alert(1)')],
    ['a script address in character references', frame('&#106;avascript:alert(1)')],
    ['a script address with a tab in it', frame('java\tscript:alert(1)')],
    ['data', frame('data:text/html,<script>alert(1)</script>')],
    ['http', frame('http://lessons.example.org/')],
    ['half an address', frame('/video/1')],
    ['no host', frame('//')],
    ['two escaped frames', '&lt;iframe src=&quot;https://a.example.org/&quot;&gt;'.repeat(2)],
    ['a name and password', frame('https://a:b@lessons.example.org/')],
    ['a page of its own', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
    ['an empty src', frame('')],
    ['two frames', frame(PAGE) + frame(PAGE)],
    ['a tag that is not finished', `<iframe src="${PAGE}"`],
    ['no frame', `<script src="${PAGE}"></script>`],
    ['another tag', `<iframes src="${PAGE}"></iframes>`],
    ['too much text', frame(PAGE) + ' '.repeat(MAX_EMBED_LENGTH)],
  ])('is not taken from %s', (_name, code) => {
    expect(embedAddress(code)).toBeUndefined();
  });

  it('is looked for quickly in hostile text', () => {
    const started = performance.now();
    embedAddress(`<iframe ${'a= '.repeat(3000)}>`);
    embedAddress(`<iframe ${'a'.repeat(9000)}>`);
    embedAddress(`<iframe${' '.repeat(9000)}`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

it('tells an embed code from an address', () => {
  expect(isEmbedCode(frame(PAGE))).toBe(true);
  expect(isEmbedCode('&lt;iframe src=')).toBe(true);
  expect(isEmbedCode(PAGE)).toBe(false);
});
