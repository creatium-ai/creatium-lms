import { act, fireEvent, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { WRITE_COPY as C } from '../../write-copy';
import { openEditor } from './openEditor';

const PICTURE = '12345678-1234-1234-1234-123456789abc';
const address = () => screen.queryByRole<HTMLInputElement>('textbox', { name: C.linkAddress });
/** False for the browser: it must not go to its own search. */
const press = (at: Element) =>
  expect(fireEvent.keyDown(at, { key: 'k', ctrlKey: true })).toBe(false);

it('asks for no link while a picture is chosen, or in a field of it', async () => {
  const { body, editor, select } = await openEditor();
  act(() => {
    editor.commands.setContent([
      { type: 'image', attrs: { pictureId: PICTURE, alt: 'Desk' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'Words' }] },
    ]);
    editor.commands.setNodeSelection(0);
  });
  press(body);
  expect(address()).toBeNull();
  press(await screen.findByRole('textbox', { name: C.describe }));
  expect(address()).toBeNull();
  select(3);
  press(body);
  expect(address()).toBeTruthy();
});

it('asks about the link that is chosen now when it is pressed again', async () => {
  const { body, editor, select } = await openEditor();
  act(() => {
    editor.commands.setContent(
      '<p><a href="https://example.org/one">One</a> and <a href="https://example.org/two">two</a></p>',
    );
  });
  select(2);
  press(body);
  expect(address()?.value).toBe('https://example.org/one');
  act(() => editor.view.focus());
  select(10);
  press(body);
  expect(address()?.value).toBe('https://example.org/two');
  expect(document.activeElement).toBe(address());
});
