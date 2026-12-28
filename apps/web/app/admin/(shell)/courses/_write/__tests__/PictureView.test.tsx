import type { ReactNodeViewProps } from '@tiptap/react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { PictureView } from '../PictureView';
import { WRITE_COPY as C } from '../write-copy';

afterEach(cleanup);

function SelectedPicture() {
  const [attrs, setAttrs] = useState({
    pictureId: '12345678-1234-1234-1234-123456789abc',
    alt: 'Desk',
    decorative: false,
    caption: '',
    size: 'full',
    side: null as string | null,
  });
  const view = {
    selected: true,
    node: { attrs },
    updateAttributes: (patch: Partial<typeof attrs>) => setAttrs((old) => ({ ...old, ...patch })),
  } as unknown as ReactNodeViewProps;
  return <PictureView {...view} />;
}

it('restores the description if the author unchecks decorative', async () => {
  const user = userEvent.setup();
  renderInTheme(<SelectedPicture />);
  const checkbox = screen.getByRole('checkbox', { name: C.decorative });
  const image = screen.getByRole('img', { name: 'Desk' });
  await user.click(checkbox);
  expect(image.getAttribute('alt')).toBe('');
  expect(screen.queryByRole('textbox', { name: C.describe })).toBeNull();
  await user.keyboard(' ');
  expect(image.getAttribute('alt')).toBe('Desk');
  expect(screen.getByRole('textbox', { name: C.describe })).toHaveProperty('value', 'Desk');
});

it('makes room beside a full picture and centres it again at full width', async () => {
  const user = userEvent.setup();
  renderInTheme(<SelectedPicture />);
  const button = (name: string) => screen.getByRole('button', { name });
  const chosen = (name: string) => expect(button(name).getAttribute('aria-pressed')).toBe('true');
  chosen(C.middle);
  await user.click(button(C.left));
  chosen(C.left);
  chosen(C.medium);
  await user.click(button(C.small));
  await user.click(button(C.right));
  chosen(C.small);
  chosen(C.right);
  await user.click(button(C.full));
  chosen(C.full);
  chosen(C.middle);
});
