import type { ReactNodeViewProps } from '@tiptap/react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ButtonView } from '../ButtonView';
import { WRITE_COPY as C } from '../write-copy';

afterEach(cleanup);

function showButton() {
  const updateAttributes = vi.fn();
  const attrs = { label: 'Start', url: 'https://example.org/' };
  const view = {
    selected: true,
    node: { attrs },
    updateAttributes,
  } as unknown as ReactNodeViewProps;
  renderInTheme(<ButtonView {...view} />);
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
  expect(updateAttributes).not.toHaveBeenCalled();
  expect(label.value).toBe(attrs.label);
  expect(url.value).toBe(attrs.url);
});

it('commits only completed edits and cancels with Escape', async () => {
  const { label, url, updateAttributes, user } = showButton();
  await user.clear(label);
  await user.type(label, 'Begin');
  expect(updateAttributes).not.toHaveBeenCalled();
  await user.tab();
  expect(updateAttributes).toHaveBeenCalledWith({ label: 'Begin' });
  await user.clear(url);
  await user.type(url, 'learn.example.org{Enter}');
  expect(updateAttributes).toHaveBeenLastCalledWith({ url: 'https://learn.example.org/' });
  await user.type(label, 'again{Escape}');
  expect(updateAttributes).toHaveBeenCalledTimes(2);
});
