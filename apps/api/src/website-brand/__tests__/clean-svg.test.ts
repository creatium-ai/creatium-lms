import { describe, expect, it } from 'vitest';
import { cleanSvgFile } from '../clean-svg.js';

const cleaned = (inside: string, attributes = 'viewBox="0 0 40 10"') =>
  cleanSvgFile(`<?xml version="1.0"?><svg ${attributes}>${inside}<path d="M0 0h9"/></svg>`) ?? '';

describe('a drawing from a website', () => {
  it('keeps its shapes and colors and gets a size of its own', () => {
    expect(cleaned('<g fill="#6b2d6b"><circle r="3"/></g>')).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10" viewBox="0 0 40 10">' +
        '<g fill="#6b2d6b"><circle r="3"></circle></g><path d="M0 0h9"></path></svg>',
    );
  });

  it.each([
    ['width="1000000000" height="500000000"', 'width="2000" height="1000"'],
    ['viewBox="0 0 1e9 1e9"', 'width="2000" height="2000"'],
  ])('is never larger than a screen needs: %s', (size, shown) => {
    expect(cleaned('', size)).toContain(`<svg xmlns="http://www.w3.org/2000/svg" ${shown}`);
  });

  it('takes the colors of its own classes and styles along', () => {
    const drawing = cleaned(
      '<style>.a{fill:#6b2d6b;behavior:url(x)}</style><rect class="a" style="stroke:#fff"/>',
    );
    expect(drawing).toContain('<rect fill="#6b2d6b" stroke="#fff"></rect>');
    expect(drawing).not.toMatch(/style|behavior/);
  });

  it.each([
    ['a script', '<script>alert(1)</script>'],
    ['a handler', '<rect onload="alert(1)" onclick="alert(1)"/>'],
    [
      'a page inside',
      '<foreignObject><iframe src="https://alert.example"></iframe></foreignObject>',
    ],
    ['a picture from elsewhere', '<image href="https://alert.example/a.png"/>'],
    ['a shape from elsewhere', '<use xlink:href="https://alert.example/a.svg#b"/>'],
    ['a fill from elsewhere', '<rect fill="url(https://alert.example/#a)"/>'],
    ['a hidden address', '<rect fill="u\\72l(https://alert.example/)"/>'],
    ['a mask from a set', `<rect mask='image-set("https://alert.example/a.png" 1x)'/>`],
    ['a mask from a set without a colon', `<rect mask='image-set("//alert.example/a.png" 1x)'/>`],
    ['a link', '<a href="javascript:alert(1)"><rect/></a>'],
    ['a change over time', '<rect><set attributeName="href" to="javascript:alert(1)"/></rect>'],
    ['a value that breaks out', '<rect id="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"/>'],
  ])('loses %s', (_what, inside) => {
    const drawing = cleaned(inside);
    expect(drawing).toContain('<path d="M0 0h9">');
    expect(drawing).not.toMatch(/<script|alert\.example|javascript:|onload|onclick|<a |<set/);
  });

  it('keeps colors and moves that are written as a call', () => {
    const inside = '<rect fill="rgb(1 2 3)" transform="translate(1 2) rotate (3)"/>';
    expect(cleaned(inside)).toContain(inside.replace('/>', '></rect>'));
  });

  it('may point at its own parts', () => {
    const inside = '<use href="#a"/><rect fill="url(#b)"/>';
    expect(cleaned(inside)).toContain('<use href="#a"></use><rect fill="url(#b)"></rect>');
  });

  it.each([
    ['has no size', '<svg><path d="M0 0h9"/></svg>'],
    ['is all but a line', '<svg viewBox="0 0 1e9 1"><path d="M0 0h9"/></svg>'],
    ['is endless', '<svg viewBox="0 0 1e999 1e999"><path d="M0 0h9"/></svg>'],
    ['has no shape', '<svg viewBox="0 0 9 9"><text>Plumfield</text></svg>'],
    ['is no drawing', '<html><body>Not found</body></html>'],
    ['is very long', `<svg viewBox="0 0 9 9"><path d="${'M0 0'.repeat(60_000)}"/></svg>`],
    [
      'shows its parts too often',
      `<svg viewBox="0 0 9 9"><path/>${'<use href="#a"/>'.repeat(9)}</svg>`,
    ],
    ['has very many shapes', `<svg viewBox="0 0 9 9">${'<path d="M0 0"/>'.repeat(4000)}</svg>`],
  ])('is refused when it %s', (_why, text) => {
    expect(cleanSvgFile(text)).toBeUndefined();
  });
});
