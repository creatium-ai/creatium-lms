import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../test/me';
import { renderInTheme } from '../../../test/render';
import { loadMe } from '../../_api/me';
import { LmsGone } from '../LmsGone';

const set = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({ cookies: async () => ({ set }) }));
vi.mock('../../_api/me', () => ({ loadMe: vi.fn() }));

beforeEach(() => set.mockClear());
afterEach(cleanup);

it('says it, and which LMS this is, until it is read', async () => {
  const who = signedInAs();
  vi.mocked(loadMe).mockResolvedValue(who);
  renderInTheme(<LmsGone name="Pine School" />);
  const dialog = screen.getByRole('dialog', { name: 'The LMS you had open is not available' });
  expect(dialog.textContent).toContain('You are now in Pine School.');
  expect(set).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  // From now on this one is the open one, so it is not said again.
  const id = who.kind === 'ok' && who.me.organisationId;
  await waitFor(() => expect(set).toHaveBeenCalledWith('lms_company', id, expect.anything()));
});

it('keeps nothing for someone the API did not answer for', async () => {
  vi.mocked(loadMe).mockClear();
  vi.mocked(loadMe).mockResolvedValue({ kind: 'company_changed' });
  renderInTheme(<LmsGone name={null} />);
  expect(screen.getByText(/another one of your LMSs/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(loadMe).toHaveBeenCalled());
  expect(set).not.toHaveBeenCalled();
});
