import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { button, openEditor } from './openEditor';

const bar = () => screen.queryByRole('toolbar', { name: 'Selection tools' });
const paint = () => button('Copy formatting');

it('copies stored marks and replaces existing marks on exactly one completed drag', async () => {
  const { body, editor, select } = await openEditor();
  act(() => {
    editor.commands.setMark('color', { color: 'accent' });
  });
  expect(button('Redo').nextElementSibling).toBe(paint());
  await userEvent.click(paint());
  expect(paint().getAttribute('aria-pressed')).toBe('true');
  fireEvent.pointerDown(body);
  select(5, 6);
  expect(editor.isActive('italic')).toBe(true);
  select(5, 8);
  fireEvent.pointerUp(body);
  expect(editor.isActive('bold')).toBe(true);
  expect(editor.isActive('italic')).toBe(false);
  expect(editor.getAttributes('color')).toEqual({ color: 'accent' });
  expect(paint().getAttribute('aria-pressed')).toBe('false');
  select(9, 12);
  expect(editor.isActive('bold')).toBe(false);
});

it('repeats after double click until Escape or another click', async () => {
  const { editor, select } = await openEditor();
  await userEvent.dblClick(paint());
  for (const at of [5, 9]) {
    select(at, at + 3);
    expect(editor.isActive('bold')).toBe(true);
    expect(paint().getAttribute('aria-pressed')).toBe('true');
  }
  await userEvent.keyboard('{Escape}');
  expect(paint().getAttribute('aria-pressed')).toBe('false');
  await userEvent.dblClick(paint());
  await userEvent.click(paint());
  expect(paint().getAttribute('aria-pressed')).toBe('false');
});

it('copies plain text by keyboard and waits for Shift release', async () => {
  const { editor, select, body } = await openEditor();
  select(10);
  paint().focus();
  await userEvent.keyboard('{Enter}');
  fireEvent.keyDown(body, { key: 'Shift', shiftKey: true });
  select(1, 2);
  select(1, 4);
  expect(editor.isActive('bold')).toBe(true);
  fireEvent.keyUp(body, { key: 'Shift' });
  expect(editor.isActive('bold')).toBe(false);
});

it('offers six familiar tools without taking focus and can be reached and dismissed by keyboard', async () => {
  const { body, editor, select } = await openEditor(true);
  select(5, 8);
  const tools = within(bar()!);
  expect(tools.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
    'Bold',
    'Italic',
    'Underline',
    'Text color',
    'Highlight',
    'Link',
  ]);
  expect(document.activeElement).toBe(body);
  await userEvent.click(tools.getByRole('button', { name: 'Underline' }));
  expect(editor.isActive('underline')).toBe(true);
  expect(document.activeElement).toBe(body);
  fireEvent.keyDown(body, { altKey: true, key: 'F10' });
  expect(document.activeElement).toBe(tools.getByRole('button', { name: 'Bold' }));
  await userEvent.keyboard('{Escape}');
  expect(bar()).toBeNull();
  expect(document.activeElement).toBe(body);
  select(9, 12);
  expect(bar()).toBeTruthy();
  select(9);
  expect(bar()).toBeNull();
});

it('stays above or below the range within the viewport and hides offscreen', async () => {
  const { body, select } = await openEditor(true);
  let rect = new DOMRect(window.innerWidth - 20, 160, 20, 48);
  Range.prototype.getBoundingClientRect = () => rect;
  select(1, 4);
  const card = bar()!;
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 220, 40));
  fireEvent.resize(window);
  expect(parseFloat(card.style.top) + 40).toBeLessThan(rect.top);
  expect(parseFloat(card.style.left) + 220).toBeLessThan(window.innerWidth);
  rect = new DOMRect(0, 2, 20, 50);
  fireEvent.scroll(body);
  expect(parseFloat(card.style.top)).toBeGreaterThan(rect.bottom);
  expect(parseFloat(card.style.left)).toBeGreaterThan(0);
  rect = new DOMRect(100, -90, 200, 40);
  fireEvent.scroll(body);
  expect(bar()).toBeNull();
});

it('uses the existing color and link panels', async () => {
  const { select } = await openEditor(true);
  select(1, 4);
  await userEvent.click(within(bar()!).getByRole('button', { name: 'Highlight' }));
  expect(screen.getByRole('group', { name: 'Highlight' })).toBeTruthy();
  select(5, 8);
  await userEvent.click(within(bar()!).getByRole('button', { name: 'Link' }));
  expect(screen.getByRole('textbox', { name: 'Link address' })).toBeTruthy();
});

it('hides the bar in a fold-out title and shows it in the body', async () => {
  const { editor, select } = await openEditor(true);
  act(() => {
    editor.commands.setContent(
      '<details><summary>Why</summary><div data-type="detailsContent"><p>Try</p></div></details>',
    );
  });
  select(2, 5);
  expect(editor.state.selection.$from.parent.type.name).toBe('detailsSummary');
  expect(bar()).toBeNull();
  select(8, 11);
  expect(bar()).toBeTruthy();
});

it('leaves touch selections alone even with a fine pointer', async () => {
  const { body, select } = await openEditor(true);
  const user = userEvent.setup();
  select(1, 4);
  expect(bar()).toBeTruthy();
  await user.pointer({ target: body, keys: '[TouchA>]' });
  select(5, 8);
  expect(bar()).toBeNull();
  await user.pointer({ target: body, keys: '[/TouchA]' });
});

it.each([
  ['Text color', 3],
  ['Highlight', 4],
  ['Link', 5],
] as const)('opens %s by keyboard and returns the selection on Escape', async (name, tabs) => {
  const user = userEvent.setup();
  const { body, editor, select } = await openEditor(true);
  select(5, 8);
  await user.keyboard('{Alt>}{F10}{/Alt}');
  await user.keyboard('{Tab}'.repeat(tabs));
  expect(document.activeElement).toBe(within(bar()!).getByRole('button', { name }));
  await user.keyboard('{Enter}');
  const panel =
    name === 'Link'
      ? screen.getByRole('textbox', { name: 'Link address' })
      : screen.getByRole('group', { name });
  expect(document.activeElement).toBe(panel.querySelector('button') ?? panel);
  await user.keyboard('{Escape}');
  expect(panel.isConnected).toBe(false);
  expect(document.activeElement).toBe(body);
  expect(editor.state.selection).toMatchObject({ from: 5, to: 8 });
  expect(window.getSelection()?.toString()).toBe('two');
});

it('dismisses the palette when clicking the selection bar kept focus in the page', async () => {
  const { body, select } = await openEditor(true);
  select(5, 8);
  await userEvent.click(within(bar()!).getByRole('button', { name: 'Highlight' }));
  expect(document.activeElement).toBe(body);
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('group', { name: 'Highlight' })).toBeNull();
  expect(window.getSelection()?.toString()).toBe('two');
});

it('cancels painting and leaves the native menu on read-only pages', async () => {
  const { editor, select, body } = await openEditor(true);
  await userEvent.click(paint());
  act(() => editor.setEditable(false));
  select(5, 8);
  expect(paint()).toHaveProperty('disabled', true);
  expect(paint().getAttribute('aria-pressed')).toBe('false');
  expect(editor.isActive('italic')).toBe(true);
  expect(bar()).toBeNull();
  expect(fireEvent.contextMenu(body)).toBe(true);
  expect(screen.queryByRole('menu')).toBeNull();
});
