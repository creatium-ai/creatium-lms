import type { ReactNodeViewProps } from '@tiptap/react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { NodeField } from '../NodeField';
import { WRITE_COPY as C } from '../write-copy';

afterEach(cleanup);

function Editor() {
  const [title, setTitle] = useState('Chart');
  const view = {
    node: { attrs: { title } },
    updateAttributes: (patch: { title: string }) => setTitle(patch.title),
  } as unknown as ReactNodeViewProps;
  return <NodeField view={view} name="title" />;
}

it('restores a cleared embed name and keeps a replacement', async () => {
  const user = userEvent.setup();
  renderInTheme(<Editor />);
  const name = screen.getByRole<HTMLInputElement>('textbox', { name: C.embedName });
  await user.click(name);
  await user.keyboard('{End}' + '{Backspace}'.repeat(name.value.length));
  expect(screen.getByRole('alert').textContent).toBe(C.embedNameBad);
  await user.tab();
  expect(name.value).toBe('Chart');
  expect(screen.queryByRole('alert')).toBeNull();
  await user.clear(name);
  await user.type(name, 'Map');
  await user.tab();
  expect(name.value).toBe('Map');
  expect(screen.queryByRole('alert')).toBeNull();
});
