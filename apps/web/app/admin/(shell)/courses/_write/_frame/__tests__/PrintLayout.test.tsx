import { act, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { openEditor } from './openEditor';

const before = () => fireEvent(window, new Event('beforeprint'));
const after = () => fireEvent(window, new Event('afterprint'));

function printRule(selector: string) {
  const style = document.querySelector<HTMLStyleElement>('style[data-page-print]')!;
  const media = style.sheet!.cssRules[0] as CSSMediaRule;
  const rules = Array.from(media.cssRules) as CSSStyleRule[];
  const match = rules.find((rule) => rule.selectorText === '[data-lesson-sheet] ' + selector);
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

it('suppresses the caret, gap cursor and space for the background-only note icon', async () => {
  await openEditor();
  expect(printRule('.ProseMirror').getPropertyValue('caret-color')).toBe('transparent');
  expect(printRule('.ProseMirror-gapcursor').display).toBe('none');
  expect(printRule('aside::before').display).toBe('none');
  expect(printRule('aside').getPropertyValue('padding-inline-start')).toBe('20px');
});
