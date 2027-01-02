import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { turnCommunity } from '../actions';
import { OnOff } from '../OnOff';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({ turnCommunity: vi.fn() }));
vi.mock('../../../../../_lms/leave', () => ({ reloadPage: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function answer(name: string) {
  fireEvent.click(screen.getByRole('switch'));
  const dialog = screen.getByRole('alertdialog');
  fireEvent.click(within(dialog).getByRole('button', { name }));
  return dialog.textContent;
}

it('says before it is on who can read and write', async () => {
  vi.mocked(turnCommunity).mockResolvedValue('saved');
  renderInTheme(<OnOff settings={{ enabled: false, version: 3 }} />);
  expect(answer('Turn on')).toContain('Everybody in the company can read and write posts');
  await waitFor(() => expect(turnCommunity).toHaveBeenCalledWith({ enabled: true, version: 3 }));
});

it('says so when another admin was first', async () => {
  vi.mocked(turnCommunity).mockResolvedValue('conflict');
  renderInTheme(<OnOff settings={{ enabled: true, version: 3 }} />);
  expect(answer('Turn off')).toContain('They are kept');
  expect((await screen.findByRole('alert')).textContent).toContain('Another admin changed this');
  expect(screen.getByRole('switch').hasAttribute('disabled')).toBe(true);
});
