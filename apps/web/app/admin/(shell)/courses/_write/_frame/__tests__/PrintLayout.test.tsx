import { act, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { openEditor } from './openEditor';

const before = () => fireEvent(window, new Event('beforeprint'));
const after = () => fireEvent(window, new Event('afterprint'));

function printRules() {
  const style = document.querySelector<HTMLStyleElement>('style[data-page-print]')!;
  const media = style.sheet!.cssRules[0] as CSSMediaRule;
  return Array.from(media.cssRules) as CSSStyleRule[];
}

function printRule(selector: string) {
  const match = printRules().find(
    (rule) => rule.selectorText === '[data-lesson-sheet] ' + selector,
  );
  expect(match, selector).toBeDefined();
  return match!.style;
}

it('uses the current lesson title during printing and restores the tab title', async () => {
  const { body, unmount } = await openEditor();
  document.title = 'Courses';
  let title = '';
  const print = vi.spyOn(window, 'print').mockImplementation(() => {
    title = document.title;
    before();
    after();
  });
  fireEvent.keyDown(body, { key: 'p', ctrlKey: true });
  expect(print).toHaveBeenCalledOnce();
  expect(title).toBe('Sample');
  expect(document.title).toBe('Courses');
  before();
  expect(document.title).toBe('Sample');
  after();
  expect(document.title).toBe('Courses');
  before();
  unmount();
  expect(document.title).toBe('Courses');
});

it('prints notes in reference order after the words, including repeated text', async () => {
  const { editor, body } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<p>A<sup data-note="First"></sup>B<sup data-note="Next"></sup></p>' +
        '<p>C<sup data-note="First"></sup></p>',
    );
  });
  const sheet = body.closest('[data-lesson-sheet]')!;
  before();
  const list = sheet.querySelector('ol')!;
  expect(list).toBeTruthy();
  expect(printRule('[data-print-notes]').display).toBe('block');
  expect(printRule('[data-print-notes]').getPropertyValue('list-style')).toBe('decimal');
  expect(body.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(Array.from(list.children, (li) => li.textContent)).toEqual(['First', 'Next', 'First']);
  const numbers = body.querySelectorAll<HTMLElement>('[style*="--footnote-number"]');
  expect(Array.from(numbers, (el) => el.style.getPropertyValue('--footnote-number'))).toEqual([
    '"1"',
    '"2"',
    '"3"',
  ]);
  after();
  expect(sheet.querySelector('ol')).toBeNull();
});

it('uses a repeating header and proportional widths without editing the live table', async () => {
  const { editor, body } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<table><tr><th colwidth="120">A</th><th colwidth="360">B</th></tr>' +
        '<tr><td>C</td><td>D</td></tr></table>',
    );
  });
  const table = body.querySelector('table')!;
  const doc = editor.state.doc;
  before();
  const printed = body.querySelector('thead')?.closest('table');
  expect(printed?.tHead?.textContent).toBe('AB');
  expect(printRule('[data-print-table]').display).toBe('table');
  expect(printRule('table:has(+ [data-print-table])').display).toBe('none');
  expect(printed?.tBodies[0]?.textContent).toBe('CD');
  expect(Array.from(printed!.querySelectorAll('col'), (col) => col.style.width)).toEqual([
    '25%',
    '75%',
  ]);
  expect(printRule('col').width).not.toBe('auto');
  expect(printRule('thead').display).toBe('table-header-group');
  expect(printRule('.tableWrapper').border).toBe('none');
  expect(printRule('table').getPropertyValue('border-collapse')).toBe('separate');
  after();
  expect(body.querySelectorAll('table')).toHaveLength(1);
  expect(table.tHead).toBeNull();
  expect(table.rows).toHaveLength(2);
  expect(editor.state.doc).toBe(doc);
});

it('keeps a header spanning two rows in the same body as the values beside it', async () => {
  const { editor, body } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<table><tr><th>Amount</th><th rowspan="2">Unit</th></tr><tr><td>3</td></tr></table>',
    );
  });
  before();
  const printed = body.querySelector<HTMLTableElement>('[data-print-table]')!;
  expect(printed.tHead).toBeNull();
  expect(printed.tBodies[0]?.rows).toHaveLength(2);
  expect(printed.rows[0]?.cells[1]?.rowSpan).toBe(2);
  expect(printed.rows[1]?.cells[0]?.textContent).toBe('3');
  after();
});

it('prints the dividing line on the repeating header itself only once', async () => {
  const { editor, body } = await openEditor();
  act(() => {
    editor.commands.setContent('<table><tr><th>A</th></tr><tr><td>B</td></tr></table>');
  });
  before();
  const header = body.querySelector('[data-print-table] thead th')!;
  const value = body.querySelector('[data-print-table] tbody td')!;
  const borders = (cell: Element, side: string) =>
    printRules().filter(
      (rule) => rule.style?.getPropertyValue(side) && cell.matches(rule.selectorText),
    );
  const line = borders(header, 'border-bottom')[0]?.style;
  expect(line?.getPropertyValue('border-bottom')).toBe('1px solid #ccc');
  expect(line?.getPropertyPriority('border-bottom')).toBe('important');
  expect(borders(header, 'border-top')).toHaveLength(1);
  expect(borders(value, 'border-top')).toHaveLength(0);
  after();
});

it('leaves out the empty line that is there to go on writing after a package', async () => {
  const { body, editor } = await openEditor();
  const words = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const last = (content: object[]) => {
    act(() => void editor.commands.setContent({ type: 'doc', content }));
    return body.lastElementChild!;
  };
  const isLeftOut = (line: Element) =>
    printRules().some(
      ({ style, selectorText }) =>
        style?.display === 'none' &&
        selectorText.includes('p:last-child') &&
        line.matches(selectorText),
    );
  const empty = last([words('That is all.'), { type: 'package' }]);
  expect(empty.tagName).toBe('P');
  expect(empty.textContent).toBe('');
  expect(isLeftOut(empty)).toBe(true);
  expect(isLeftOut(last([{ type: 'package' }, words('See you tomorrow.')]))).toBe(false);
});

const hasNoSpace = (block: Element | null): boolean =>
  printRules().some(
    ({ style, selectorText }) =>
      parseFloat(style?.getPropertyValue('margin-bottom') ?? '') === 0 &&
      block?.matches(selectorText),
  );

it('leaves no space under the last block, which could take a page of its own', async () => {
  const { body, editor } = await openEditor();
  const words = { type: 'paragraph', content: [{ type: 'text', text: 'That is all.' }] };
  act(
    () => void editor.commands.setContent({ type: 'doc', content: [words, { type: 'package' }] }),
  );
  const pack = body.lastElementChild?.previousElementSibling ?? null;
  expect(hasNoSpace(pack)).toBe(true);
  expect(hasNoSpace(pack?.previousElementSibling ?? null)).toBe(false);
  act(() => void editor.commands.setContent({ type: 'doc', content: [words, words] }));
  expect(hasNoSpace(body.lastElementChild)).toBe(true);
  expect(hasNoSpace(body.firstElementChild)).toBe(false);
});

it.each([
  ['a quote', '<blockquote><p>One</p><p>Two</p></blockquote>'],
  ['a list', '<ul><li>One</li><li>Two</li></ul>'],
])('keeps the space inside %s at the end of a page', async (_, html) => {
  const { body, editor } = await openEditor();
  // With an empty line after it, and as the last block.
  for (const content of [`${html}<p></p>`, html]) {
    act(() => void editor.commands.setContent(content));
    const block = body.querySelector(':scope > :is(blockquote, ul)')!;
    expect(block.children).toHaveLength(2);
    expect(hasNoSpace(block)).toBe(true);
    expect(hasNoSpace(block.lastElementChild)).toBe(true);
    expect(hasNoSpace(block.firstElementChild)).toBe(false);
  }
});

it('suppresses the caret, gap cursor and space for the background-only note icon', async () => {
  await openEditor();
  expect(printRule('.ProseMirror').getPropertyValue('caret-color')).toBe('transparent');
  expect(printRule('.ProseMirror-gapcursor').display).toBe('none');
  expect(printRule('aside::before').display).toBe('none');
  expect(printRule('aside').getPropertyValue('padding-inline-start')).toBe('20px');
});
