import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { button, openEditor } from './openEditor';

const paint = () => userEvent.click(button('Copy formatting'));

it('copies only the look of a link and keeps destination links intact', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<p><a href="https://example.org/a"><strong>One</strong></a> two ' +
        '<a href="https://example.org/b"><em>six</em></a></p>',
    );
  });
  select(2);
  await paint();
  select(5, 12);
  expect(editor.isActive('bold')).toBe(true);
  expect(editor.isActive('italic')).toBe(false);
  expect(Array.from(body.querySelectorAll('a'), (a) => [a.textContent, a.href])).toEqual([
    ['One', 'https://example.org/a'],
    ['six', 'https://example.org/b'],
  ]);
});

it('keeps a destination link even when the source mark excludes other marks', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent('<p><code>One</code> two <a href="https://example.org">six</a></p>');
  });
  select(2);
  await paint();
  select(5, 12);
  expect(body.querySelector('a')?.textContent).toBe('six');
  expect(body.querySelector('code:last-of-type')?.textContent).toContain('two');
});

it('paints just the selected cells across rows and samples a cell selection', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<p><strong>One</strong> two</p><table><tr><td>A</td><td>B</td></tr>' +
        '<tr><td>C</td><td>D</td></tr></table>',
    );
  });
  select(2);
  await paint();
  const cells = Array.from(
    body.querySelectorAll('td'),
    (cell) => editor.view.posAtDOM(cell, 0) - 1,
  );
  act(() => {
    editor.commands.setCellSelection({ anchorCell: cells[0]!, headCell: cells[2]! });
  });
  expect(Array.from(body.querySelectorAll('td strong'), (el) => el.textContent)).toEqual([
    'A',
    'C',
  ]);
  await paint();
  select(5, 8);
  expect(editor.isActive('bold')).toBe(true);
});

it('takes the heading level, alignment and spacing only from a whole paragraph', async () => {
  const { editor, body, select } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<h3 data-align="center" data-spacing="wide"><strong>One</strong></h3><p>two</p><p>six</p>',
    );
  });
  select(1, 3);
  await paint();
  select(6, 9);
  expect(body.querySelector('p strong')?.textContent).toBe('two');
  select(1, 4);
  await paint();
  select(11, 14);
  expect(body.querySelectorAll('h3[data-align="center"][data-spacing="wide"]')).toHaveLength(2);
  expect(body.querySelector('h3:last-of-type strong')?.textContent).toBe('six');
  select(6, 9);
  await paint();
  select(11, 14);
  expect(body.querySelectorAll('h3')).toHaveLength(1);
  expect(body.querySelector('p[data-align],p[data-spacing]')).toBeNull();
});
