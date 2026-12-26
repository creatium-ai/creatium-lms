import type { ReactNodeViewProps } from '@tiptap/react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ButtonView } from '../ButtonView';
import { WRITE_COPY as C } from '../write-copy';

afterEach(cleanup);

function showButton() {
  const updateAttributes = vi.fn();
  const attrs = { label: 'Start', url: 'https://example.org/' };
  let undo = () => {};
  function Editor() {
    const [current, setCurrent] = useState(attrs);
    undo = () => setCurrent(attrs);
    const view = {
      selected: true,
      node: { attrs: current },
      updateAttributes(patch: Partial<typeof attrs>) {
        updateAttributes(patch);
        setCurrent((before) => ({ ...before, ...patch }));
      },
    } as unknown as ReactNodeViewProps;
    return <ButtonView {...view} />;
  }
  renderInTheme(
    <>
      <Editor />
      <button onClick={() => undo()}>Undo</button>
    </>,
  );
  const label = screen.getByRole('textbox', { name: C.buttonLabel }) as HTMLInputElement;
  const url = screen.getByRole('textbox', { name: C.linkAddress }) as HTMLInputElement;
  return { label, url, updateAttributes, attrs, user: userEvent.setup() };
}

it('keeps the saved button intact while both fields are erased key by key', async () => {
  const { label, url, updateAttributes, attrs, user } = showButton();
  for (const field of [label, url]) {
    await user.click(field);
    await user.keyboard('{End}' + '{Backspace}'.repeat(field.value.length));
    expect(field.value).toBe('');
    await user.tab();
  }
  expect(updateAttributes).toHaveBeenLastCalledWith({ url: attrs.url });
  expect(label.value).toBe(attrs.label);
  expect(url.value).toBe(attrs.url);
});

it('writes valid changes before blur and keeps keyboard focus on Enter and Escape', async () => {
  const { label, url, updateAttributes, user } = showButton();
  await user.clear(label);
  await user.type(label, 'Begin now');
  expect(updateAttributes).toHaveBeenLastCalledWith({ label: 'Begin now' });
  await user.tab();
  await user.clear(url);
  await user.type(url, 'learn.example.org');
  expect(updateAttributes).toHaveBeenLastCalledWith({ url: 'https://learn.example.org/' });
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(url);
  expect(url.value).toBe('https://learn.example.org/');
  await user.type(label, 'again{Escape}');
  expect(document.activeElement).toBe(label);
  expect(label.value).toBe('Begin now');
  expect(updateAttributes).toHaveBeenLastCalledWith({ label: 'Begin now' });
});

it('follows editor undo and does not resave stale values on Tab', async () => {
  const { label, url, updateAttributes, attrs, user } = showButton();
  await user.type(label, ' changed{Enter}');
  await user.type(url, 'changed');
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  updateAttributes.mockClear();
  expect(label.value).toBe(attrs.label);
  expect(url.value).toBe(attrs.url);
  await user.click(label);
  await user.tab();
  await user.tab();
  expect(updateAttributes).not.toHaveBeenCalled();
});

it('explains a refused address even after the saved one returns', async () => {
  const { url, attrs, user } = showButton();
  await user.clear(url);
  await user.type(url, 'wrong');
  await user.tab();
  expect(url.value).toBe(attrs.url);
  expect(screen.getByRole('alert').textContent).toBe(C.linkBad);
});
