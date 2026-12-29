import type { PageBlock, PageParagraph } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { PageBody } from '../PageBody';

afterEach(cleanup);

const text = (words: string, ...marks: object[]) =>
  ({ type: 'text', text: words, ...(marks.length > 0 ? { marks } : {}) }) as never;
const show = (...content: PageBlock[]) =>
  renderInTheme(<PageBody doc={{ type: 'doc', content }} pictureAt={(id) => `/pictures/${id}`} />)
    .container;
const link = (href: string) => ({ type: 'link', attrs: { href } });

describe('a page as it is read', () => {
  it('draws headings, lists, quotes and a line', () => {
    const page = show(
      { type: 'heading', attrs: { level: 2 }, content: [text('First')] },
      { type: 'heading', attrs: { level: 3 }, content: [text('Smaller')] },
      {
        type: 'orderedList',
        content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('One')] }] }],
      },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [text('Said')] }] },
      { type: 'horizontalRule' },
    );
    expect(screen.getByRole('heading', { level: 2, name: 'First' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Smaller' })).toBeTruthy();
    expect(page.querySelector('ol > li')?.textContent).toBe('One');
    expect(page.querySelector('blockquote')?.textContent).toBe('Said');
    expect(page.querySelector('hr')).toBeTruthy();
  });

  it('writes out what looks like HTML', () => {
    const page = show({ type: 'paragraph', content: [text('<img src=x onerror=alert(1)>')] });
    expect(page.querySelector('img')).toBeNull();
    expect(page.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('draws every look words can have, and an own color for light and dark pages', () => {
    const page = show({
      type: 'paragraph',
      content: [
        text('out', { type: 'strike' }),
        text('2', { type: 'superscript' }),
        text('x', { type: 'subscript' }),
        text('npm', { type: 'code' }),
        text('sample', { type: 'font', attrs: { name: 'mono' } }),
        text('big', { type: 'size', attrs: { size: 'large' } }),
        text('ours', { type: 'color', attrs: { color: 'main' } }),
        text('mine', { type: 'highlight', attrs: { color: '#FFFF00' } }),
      ],
    });
    const of = (part: string) => page.querySelector<HTMLElement>(part);
    expect(['s', 'sup', 'sub', 'code'].map((tag) => of(tag)?.textContent)).toEqual([
      'out',
      '2',
      'x',
      'npm',
    ]);
    expect(of('[data-word-font="mono"]')?.textContent).toBe('sample');
    expect(of('[data-size="large"]')?.textContent).toBe('big');
    expect(of('[data-color="main"]')?.textContent).toBe('ours');
    expect(of('mark')?.style.getPropertyValue('--highlight-dark')).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('puts lines where they stand, and lets a learner tick a check list', () => {
    const page = show(
      { type: 'paragraph', attrs: { align: 'center', indent: 2 }, content: [text('Middle')] },
      { type: 'heading', attrs: { level: 2, align: 'end' }, content: [text('Side')] },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [{ type: 'paragraph', content: [text('Call back')] }],
          },
        ],
      },
    );
    expect(page.querySelector('[data-align="center"][data-indent="2"]')).toBeTruthy();
    expect(page.querySelector('h2')?.dataset['align']).toBe('end');
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Call back' });
    box.click();
    expect(box.checked).toBe(true);
  });

  it('draws merged cells, widths and colors of a table', () => {
    const cell = (words: string, attrs?: object) => ({
      type: 'tableCell' as const,
      ...(attrs && { attrs }),
      content: [{ type: 'paragraph' as const, content: [text(words)] }],
    });
    const page = show({
      type: 'table',
      content: [
        { type: 'tableRow', content: [cell('Both', { colspan: 2, colwidth: [120, 0] })] },
        { type: 'tableRow', content: [cell('One', { color: 'main' }), cell('Two')] },
      ],
    });
    expect(page.querySelector('td')?.colSpan).toBe(2);
    expect(page.querySelectorAll('col')).toHaveLength(2);
    expect(page.querySelector('col')?.style.width).toBe('120px');
    // The column without a width keeps some room on a phone.
    expect(page.querySelector('table')?.style.minWidth).toBe('216px');
    expect(page.querySelector('[data-cell="main"]')?.textContent).toBe('One');
  });

  function moveHeading(heading: HTMLElement, top: number, pageTop: number) {
    const owner = heading.parentElement;
    if (!owner) {
      throw new Error('Expected the heading on the lesson page');
    }
    vi.spyOn(owner, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, pageTop, 320, 2500));
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 160, 30));
  }

  it.each(['wheel', 'scroll', 'resize'])(
    'tracks a shared heading through late pictures and handles %s',
    (event) => {
      const before = window.location.href;
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
      const scroll = vi.fn();
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: scroll,
      });
      try {
        window.history.replaceState(null, '', '#page-part-2');
        const page = show(
          { type: 'image', attrs: { pictureId: 'one', alt: 'One' } },
          { type: 'image', attrs: { pictureId: 'two', alt: 'Two' } },
          { type: 'heading', attrs: { level: 2 }, content: [text('Second')] },
          { type: 'image', attrs: { pictureId: 'three', alt: 'Three' } },
        );
        expect(scroll.mock.contexts[0]).toBe(page.querySelector('#page-part-2'));
        expect(scroll).toHaveBeenCalledWith({ block: 'start' });
        screen.getByRole('img', { name: 'Three' }).dispatchEvent(new Event('load'));
        expect(scroll).toHaveBeenCalledTimes(1);
        const heading = screen.getByRole('heading', { name: 'Second' });
        // The first picture has dimensions before its load event.
        moveHeading(heading, 320, 0);
        window.dispatchEvent(new Event('scroll'));
        screen.getByRole('img', { name: 'One' }).dispatchEvent(new Event('load'));
        expect(scroll).toHaveBeenCalledTimes(2);
        if (event === 'scroll') {
          moveHeading(heading, 16, -304);
        } else if (event === 'resize') {
          moveHeading(heading, 640, 0);
        }
        window.dispatchEvent(new Event(event === 'resize' ? 'scroll' : event));
        screen.getByRole('img', { name: 'Two' }).dispatchEvent(new Event('load'));
        expect(scroll).toHaveBeenCalledTimes(event === 'resize' ? 3 : 2);
      } finally {
        window.history.replaceState(null, '', before);
        if (original) {
          Object.defineProperty(Element.prototype, 'scrollIntoView', original);
        } else {
          Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
        }
      }
    },
  );

  it('lists the headings, each leading to its place', () => {
    const page = show(
      { type: 'contents' },
      { type: 'heading', attrs: { level: 2 }, content: [text('Before')] },
      { type: 'heading', attrs: { level: 3 }, content: [text('  ')] },
      { type: 'heading', attrs: { level: 3 }, content: [text('After')] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'math', attrs: { tex: 'x=5' } }] },
    );
    const links = [...page.querySelectorAll('nav a')];
    expect(links.map((one) => one.textContent)).toEqual(['Before', 'After', 'x=5']);
    const place = links[1]?.getAttribute('href') ?? '';
    expect(page.querySelector(place)?.textContent).toBe('After');
  });

  it('numbers footnotes as they are read, and says them at the end', () => {
    const note = (words: string) => ({ type: 'footnote', attrs: { text: words } }) as never;
    const line = (...content: never[]) => ({ type: 'paragraph' as const, content });
    const page = show(
      { type: 'note', content: [line(text('In a note'), note('First'))] },
      line(text('Later'), note('Second'), note('First')),
    );
    const marks = screen.getAllByRole('link', { name: /^Footnote/ });
    expect(marks.map((one) => one.textContent)).toEqual(['1', '2', '3']);
    const place = marks[1]?.getAttribute('href') ?? '';
    expect(page.querySelector(place)?.textContent).toContain('Second');
    for (const number of [1, 2, 3]) {
      const back = screen.getByRole('link', { name: `Back to the text, footnote ${number}` });
      expect(back.getAttribute('href')).toBe(`#page-note-mark-${number}`);
    }
  });

  it('separates paragraphs in checkbox names and names an empty item', () => {
    show({
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [
            { type: 'paragraph', content: [text('Check'), text('list')] },
            { type: 'paragraph', content: [text('second line')] },
          ],
        },
        { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] },
      ],
    });
    expect(screen.getByRole('checkbox', { name: 'Checklist second line' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Checklist item 2' })).toBeTruthy();
  });

  it('keeps a text color inside the link whichever mark was saved first', () => {
    const link = { type: 'link', attrs: { href: 'https://example.org/' } };
    const color = { type: 'color', attrs: { color: 'accent' } };
    const page = show({
      type: 'paragraph',
      content: [text('first', link, color), text('second', color, link)],
    });
    const colored = page.querySelectorAll('a [data-color="accent"]');
    expect(Array.from(colored, (part) => part.textContent)).toEqual(['first', 'second']);
  });

  it('opens a link in a new tab that cannot reach back', () => {
    show({
      type: 'paragraph',
      content: [text('Guide', { type: 'bold' }, link('https://example.org/'))],
    });
    const guide = screen.getByRole('link', { name: 'Guide' });
    expect(guide.getAttribute('target')).toBe('_blank');
    expect(guide.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('makes no link of an address that is not a web page', () => {
    show({ type: 'paragraph', content: [text('Press', link('javascript:alert(1)'))] });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Press')).toBeTruthy();
  });

  it('draws a picture from here, with what it shows', () => {
    show({ type: 'image', attrs: { pictureId: 'one', alt: 'A desk' } });
    expect(screen.getByRole('img', { name: 'A desk' }).getAttribute('src')).toBe('/pictures/one');
  });

  it('renders a decorative picture with empty alt even if it has a saved description', () => {
    show({ type: 'image', attrs: { pictureId: 'one', alt: 'A desk', decorative: true } });
    expect(screen.getByRole('figure').querySelector('img')?.getAttribute('alt')).toBe('');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('draws the words under a picture, and its size', () => {
    show({
      type: 'image',
      attrs: { pictureId: 'one', alt: 'A desk', size: 'small', caption: 'By hand' },
    });
    expect(screen.getByRole('figure').textContent).toBe('By hand');
    expect(screen.getByRole('img', { name: 'A desk' }).dataset.size).toBe('small');
  });

  it('draws a button as a link, and only to a web page', () => {
    const to = (label: string, url: string) => ({ type: 'button', attrs: { label, url } }) as const;
    show(to('Practice', 'https://example.org/practice'), to('Harm', 'javascript:alert(1)'));
    const [practice, ...more] = screen.getAllByRole('link');
    expect(more).toEqual([]);
    expect(practice?.textContent).toBe('Practice');
    expect(practice?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('draws a note with its lines and lists', () => {
    const line: PageParagraph = { type: 'paragraph', content: [text('Listen')] };
    show({
      type: 'note',
      content: [line, { type: 'bulletList', content: [{ type: 'listItem', content: [line] }] }],
    });
    const note = screen.getByRole('note');
    expect(note.querySelector('p')?.textContent).toBe('Listen');
    expect(note.querySelector('ul > li')?.textContent).toBe('Listen');
  });

  it('draws a table whose headers name their columns and rows', () => {
    const cell = (type: 'tableHeader' | 'tableCell', words: string) => ({
      type,
      content: [{ type: 'paragraph' as const, content: [text(words)] }],
    });
    show({
      type: 'table',
      content: [
        { type: 'tableRow', content: [cell('tableHeader', 'When'), cell('tableHeader', 'What')] },
        { type: 'tableRow', content: [cell('tableHeader', 'Before'), cell('tableCell', 'Read')] },
      ],
    });
    expect(screen.getByRole('columnheader', { name: 'What' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Before' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Read' })).toBeTruthy();
    // It can be wider than a phone, and is then moved with the arrow keys too.
    expect(screen.getByRole('group', { name: 'Table' }).tabIndex).toBe(0);
  });

  it('keeps a fold-out closed under its title', () => {
    const page = show({
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'If they wait' }] },
        { type: 'detailsContent', content: [{ type: 'paragraph', content: [text('Wait too')] }] },
      ],
    });
    expect(page.querySelector('details')?.open).toBe(false);
    expect(page.querySelector('summary')?.textContent).toBe('If they wait');
    expect(screen.getByText('Wait too')).toBeTruthy();
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>'])(
    'plays nothing from %s',
    (url) => {
      const page = show({ type: 'video', attrs: { url } });
      expect(page.querySelector('iframe, video, a')).toBeNull();
      expect(page.textContent).toBe('This video cannot be shown here.');
    },
  );

  it('gives a part no attribute of its own', () => {
    const more = { onclick: 'alert(1)', srcdoc: '<b>', dangerouslySetInnerHTML: { __html: '<b>' } };
    const page = show(
      { type: 'paragraph', content: [text('Words')], ...more, attrs: more } as never,
      { type: 'video', attrs: { url: 'https://videos.example.org/1', ...more } },
    );
    expect(page.innerHTML).not.toMatch(/onclick|srcdoc|<b>/);
  });
});

describe('another site in a page', () => {
  const embed = (url: string, more = {}): PageBlock => ({
    type: 'embed',
    attrs: { url, title: 'Calls by month', ...more },
  });

  it('is in a frame with a name that may not record', () => {
    show(embed('https://example.org/chart', { height: 'tall' }));
    const frame = screen.getByTitle('Calls by month');
    expect(frame.getAttribute('src')).toBe('https://example.org/chart');
    expect(frame.getAttribute('allow')).toBe('fullscreen');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    expect(frame.dataset.height).toBe('tall');
    const out = screen.getByRole('link', { name: 'Open in a new tab, Calls by month' });
    expect(out.getAttribute('href')).toBe('https://example.org/chart');
    expect(out.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each(['http://example.org/', `${window.location.origin}/admin`, 'javascript:alert(1)'])(
    'is not framed from %s',
    (url) => {
      const page = show(embed(url));
      expect(page.querySelector('iframe')).toBeNull();
      expect(page.textContent).toBe('This cannot be shown here.');
    },
  );
});
