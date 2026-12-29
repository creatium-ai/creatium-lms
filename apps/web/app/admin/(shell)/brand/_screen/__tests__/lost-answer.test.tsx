import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import { COPY, failureOf } from '../copy';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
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

/** Room is published, and no answer comes: it may be live. */
beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'unreachable' });
  renderInTheme(
    <BrandScreen current={PAPER} themes={THEMES} fallback="paper" logo="/original.svg" />,
  );
  await userEvent.click(radio('Room'));
  await press(COPY.publish);
  await waitFor(() => expect(alertText()).toBe(UNSURE));
});
afterEach(cleanup);

it('is still said after Undo, which does not know what is live', async () => {
  await press(COPY.undo);
  expect(radio('Paper').checked).toBe(true);
  expectLostAnswer();
  // The button went away, and the focus must not go with it.
  expect(document.activeElement?.textContent).toBe(UNSURE);
});

it('is said again once the choice is put back by hand, and the focus stays there', async () => {
  await userEvent.click(radio('Paper'));
  expectLostAnswer();
  expect(document.activeElement).toBe(radio('Paper'));
});

it('is still said when something else was chosen before Undo', async () => {
  await userEvent.click(radio('Plum and coral'));
  await press(COPY.undo);
  expectLostAnswer();
});

it('is over with the next answer, which says what is live', async () => {
  const brand: BrandView = { ...PAPER, theme: 'studio' };
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'done', brand });
  await press(COPY.publish);
  await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
  await userEvent.click(radio('Paper'));
  await press(COPY.undo);
  expect(screen.getByText(COPY.undone)).toBeTruthy();
  expect(radio('Room').checked).toBe(true);
});
