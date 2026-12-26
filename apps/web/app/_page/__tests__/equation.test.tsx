import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { equationOf } from '../equation';
import { PageMath } from '../PageMath';
import { Words } from '../PageWords';

afterEach(cleanup);
const draw = async (tex: string) => {
  const { container } = renderInTheme(<PageMath tex={tex} />);
  await waitFor(() => expect(container.querySelector('math')).toBeTruthy());
  return container;
};

describe('an equation', () => {
  it('keeps a coloured link and a line break beside inline math', async () => {
    const { container } = renderInTheme(
      <Words
        content={[
          {
            type: 'text',
            text: 'Example',
            marks: [
              { type: 'link', attrs: { href: 'https://example.org/' } },
              { type: 'color', attrs: { color: 'accent' } },
            ],
          },
          { type: 'math', attrs: { tex: 'x=5' } },
          { type: 'hardBreak' },
          { type: 'text', text: 'Next line' },
        ]}
      />,
    );
    await waitFor(() => expect(container.querySelector('math')).toBeTruthy());
    expect(container.querySelector('a [data-color="accent"]')?.textContent).toBe('Example');
    expect(container.querySelector('br')?.nextSibling?.textContent).toBe('Next line');
  });

  it('is drawn as math, without what its author typed beside it', async () => {
    const page = await draw('\\frac{a}{b} + \\sqrt{x}');
    expect(page.querySelector('mfrac')?.textContent).toBe('ab');
    expect(page.querySelector('msqrt')).toBeTruthy();
    expect(page.querySelector('annotation')).toBeNull();
    expect(page.textContent).not.toContain('frac');
  });

  it.each([
    '\\boxed{x=5}',
    '\\cancel{x}',
    '\\begin{array}{|c|c|}a&b\\end{array}',
    '\\begin{array}{c|c}a&b\\end{array}',
  ])('uses the typed equation rather than dropping rules in %s', async (tex) => {
    expect(await equationOf(tex)).toBeNull();
  });

  it('renders distinct letters even without browser mathvariant support', async () => {
    const page = await draw('\\mathbb{R}+\\mathbf{v}+\\mathcal{L}+\\mathfrak{g}');
    expect(page.querySelector('math')?.textContent).toBe('\u211d+\u{1d42f}+\u2112+\u{1d524}');
  });

  it.each([
    '\\href{javascript:alert(1)}{x}',
    '\\htmlStyle{position:fixed}{x}',
    '\\includegraphics{https://example.org/a.png}',
    '\\text{<img src=x onerror=alert(1)>}',
  ])('brings in no link, style or picture: %s', async (tex) => {
    const { container } = renderInTheme(<PageMath tex={tex} />);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(container.querySelector('a, img, [style], [href], [class^="enclosing"]')).toBeNull();
  });

  it('that cannot be read stays as it was typed', async () => {
    const { container } = renderInTheme(<PageMath tex={'\\frac{'} />);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(container.textContent).toBe('\\frac{');
  });
});
