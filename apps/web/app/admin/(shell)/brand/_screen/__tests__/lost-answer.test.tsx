import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { changeLookAction, changePictureAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY, failureOf } from '../copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../shrink', () => ({
  shrinkFor: async () => ({ contentType: 'image/png', data: 'AQ==' }),
}));
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));

const PAPER: BrandView = {
  name: null,
  look: null,
  theme: 'paper',
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};
const THEMES = [
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
] as const;
const UNSURE = failureOf('unreachable');

const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const alertText = () => screen.queryByRole('alert')?.textContent;
function expectLostAnswer() {
  expect(alertText()).toBe(UNSURE);
  expect(screen.getByRole('status', { name: COPY.state }).textContent).toBe('');
  expect(screen.queryByText(COPY.undone)).toBeNull();
  expect(screen.queryByText(COPY.published)).toBeNull();
  expect(screen.queryByText(COPY.notLive)).toBeNull();
}

const logo = () =>
  screen.getByText(COPY.yourLogo).closest('[data-over]')?.querySelector('img')?.getAttribute('src');
const choose = async (name: string) => {
  await userEvent.upload(
    screen.getByLabelText(`Change ${name}`, { selector: 'input' }),
    new File(['x'], 'picture.png', { type: 'image/png' }),
  );
  await screen.findByRole('button', { name: COPY.undo });
};

/** A logo is published, and no answer comes: it may be live. */
beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'unreachable' });
  renderInTheme(
    <BrandScreen current={PAPER} themes={THEMES} fallback="paper" logo="/original.svg" />,
  );
  await choose(COPY.yourLogo);
  await press(COPY.publish);
  await waitFor(() => expect(alertText()).toBe(UNSURE));
});
afterEach(cleanup);

it('is still said after Undo, which does not know what is live', async () => {
  await press(COPY.undo);
  expect(logo()).toBe('/original.svg');
  expectLostAnswer();
  // The button went away, and the focus must not go with it.
  expect(document.activeElement?.textContent).toBe(UNSURE);
});

it('is still said when something else was chosen before Undo', async () => {
  await choose(COPY.icon);
  await press(COPY.undo);
  expectLostAnswer();
});

it('is over with the next answer, which says what is live', async () => {
  const brand: BrandView = { ...PAPER, logo: '/logo?v=1' };
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'done', brand });
  await press(COPY.publish);
  await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
  await choose(COPY.icon);
  await press(COPY.undo);
  expect(screen.getByText(COPY.undone)).toBeTruthy();
  expect(logo()).toBe('/logo?v=1');
});

it('is over too with the answer to a color that saved itself', async () => {
  const brand: BrandView = { ...PAPER, look: { mainColor: '#6B2D5C', accentColor: '#E88D7D' } };
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand });
  await userEvent.click(radio('Plum and coral'));
  await screen.findByText(COPY.saved, {}, { timeout: 3000 });
  expect(screen.queryByText(UNSURE)).toBeNull();
});
