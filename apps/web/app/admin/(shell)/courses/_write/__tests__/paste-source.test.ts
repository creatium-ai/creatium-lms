import { describe, expect, it } from 'vitest';
import { isHtmlSource } from '../paste-source';

describe('code of a page', () => {
  it.each([
    ['a whole page', '<!DOCTYPE html>\n<html><body>Hello</body></html>'],
    ['a whole page without words', '<html lang="en"></html>'],
    ['a part of a page', '<h1>Rules</h1>\n<p>Be <b>kind</b>.</p>'],
    ['words with one bold part', 'Be kind.\n<b>Always.</b>'],
    ['lines that need no end', '<ul><li>One<li>Two</ul>'],
    ['tags in capitals', '<P ALIGN=CENTER><B>Notice</B></P>'],
    ['a style block with braces', '<style>\np { color: red }\n</style>\n<p class="a">Hi</p>'],
    ['a script inside', '<p>Hi</p><script>const a = "<b>";\nrun();</script>'],
    ['a cut with one end too many', '<p>One</p><p>Two</p><p>Three</p></div>'],
    ['a policy with words of code in it', '<p>Return the laptop; let us know = soon.</p>'],
  ])('is %s', (_what, text) => {
    expect(isHtmlSource(text)).toBe(true);
  });
});

describe('text that stays text', () => {
  it.each([
    ['plain words', 'Be kind.'],
    ['a sum', 'if a < b and c > d, then b <c> d'],
    ['a letter between signs', 'a <b and c> d'],
    ['one tag that is named', 'Use the <b> tag for bold words.'],
    ['one that only ends', 'Close it with </div>.'],
    ['tags that stand alone', 'A line<br>and<hr>more'],
    ['a mail address', 'Asha <asha@example.test>'],
    ['tags that are no HTML', '<note><to>Asha</to></note>'],
    ['a type in code', 'const list: Map<string, b> = new Map<string, b>();'],
    ['a part of an app', 'return (\n  <Card><p>Hello</p></Card>\n);'],
    ['code with a page in it', 'box.innerHTML = "<b>Hello</b>";'],
    ['a function', 'function a() {\n  say("<p>Hi</p>");\n}'],
    ['tags that are not closed', '<div><span><b>one</b>'],
    ['something endless', '<b>x</b>'.repeat(300_000)],
  ])('is %s', (_what, text) => {
    expect(isHtmlSource(text)).toBe(false);
  });

  it('is told apart at once, also when it tries to take long', () => {
    const start = performance.now();
    for (const part of [
      '<!--',
      '<script',
      '<a b="',
      "<a '",
      '<',
      '<b>',
      '</b>',
      '{ ',
      ') ',
      ')',
      '\n',
    ]) {
      isHtmlSource(part.repeat(200_000 / part.length));
    }
    isHtmlSource(`<b>${'</i>'.repeat(40_000)}`);
    isHtmlSource(`${'<b>'.repeat(40_000)}${'</i>'.repeat(40_000)}`);
    isHtmlSource(`<b>x</b>${')'.repeat(100_000)}x`);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
