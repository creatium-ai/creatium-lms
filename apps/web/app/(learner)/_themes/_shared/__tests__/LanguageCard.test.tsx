import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../test/render';
import { LanguageProvider } from '../../../../_language/LanguageProvider';
import { MY_LANGUAGE } from '../../../_client/my-settings';
import { LanguageCard as InPaper } from '../../paper/parts';
import { LanguageCard as InStudio } from '../../studio/parts';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_client/my-settings', () => ({
  MY_LANGUAGE: { save: vi.fn(), read: vi.fn() },
}));

const OFFERED = ['en', 'es'] as const;
const option = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

beforeEach(() => {
  vi.resetAllMocks();
  resetNavigation('/settings');
});
afterEach(cleanup);

it.each([
  ['paper', InPaper],
  ['studio', InStudio],
])('saves the choice at once, in %s', async (_look, LanguageCard) => {
  vi.mocked(MY_LANGUAGE.save).mockResolvedValue({ choice: 'es' });
  renderInTheme(<LanguageCard offered={OFFERED} own={null} company={null} />);
  expect(option('Same as your company (English)').checked).toBe(true);
  fireEvent.click(option('Español'));
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(option('Español').checked).toBe(true);
  expect(MY_LANGUAGE.save).toHaveBeenCalledExactlyOnceWith('es');
});

it('says that it was not saved, and shows what is', async () => {
  vi.mocked(MY_LANGUAGE.save).mockResolvedValue('failed');
  renderInTheme(<InPaper offered={OFFERED} own="en" company="es" />);
  fireEvent.click(option('Same as your company (Español)'));
  expect(await screen.findByText(/could not be saved/)).toBeTruthy();
  expect(option('English').checked).toBe(true);
});

it('is itself in the language of the page', () => {
  renderInTheme(
    <LanguageProvider language="es">
      <InPaper offered={OFFERED} own="es" company={null} />
    </LanguageProvider>,
  );
  expect(screen.getByRole('heading', { name: 'Idioma' })).toBeTruthy();
});
