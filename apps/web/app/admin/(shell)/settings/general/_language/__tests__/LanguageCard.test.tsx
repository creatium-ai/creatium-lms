import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { saveLanguageAction } from '../actions';
import { LanguageCard, LanguageNotRead } from '../LanguageCard';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({ saveLanguageAction: vi.fn(), readLanguageAction: vi.fn() }));

const OFFERED = ['en', 'es'] as const;
const select = () => screen.getByRole('combobox', { name: 'Language' });

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation('/admin/settings/general');
});
afterEach(cleanup);

it('shows English while nobody has chosen one', () => {
  renderInTheme(<LanguageCard offered={OFFERED} company={null} />);
  expect(select().textContent).toContain('English');
  expect(screen.queryByText(/translated so far/)).toBeNull();
});

it('saves the one that is chosen, and says what is not translated yet', async () => {
  vi.mocked(saveLanguageAction).mockResolvedValue({ choice: 'es' });
  renderInTheme(<LanguageCard offered={OFFERED} company="en" />);
  fireEvent.click(select());
  fireEvent.click(await screen.findByRole('option', { name: 'Español' }));
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(saveLanguageAction).toHaveBeenCalledExactlyOnceWith('es');
  expect(screen.getByText(/translated so far/)).toBeTruthy();
});

it('offers nothing to change when the saved one could not be read', () => {
  renderInTheme(<LanguageNotRead />);
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByText(/could not be read/)).toBeTruthy();
});
