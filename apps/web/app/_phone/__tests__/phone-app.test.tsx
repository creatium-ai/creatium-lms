import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { renderInTheme } from '../../../test/render';
import { PhoneApp } from '../PhoneApp';

afterEach(cleanup);

it('shows the code once asked, and gives the focus back when closed', async () => {
  renderInTheme(
    <PhoneApp>
      <svg role="img" aria-label="Code" />
    </PhoneApp>,
  );
  const button = screen.getByRole('button', { name: 'Mobile app' });
  expect(screen.queryByRole('img')).toBeNull();
  button.focus();
  fireEvent.click(button);
  expect(await screen.findByRole('dialog', { name: 'On your phone' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Code' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(button);
});
