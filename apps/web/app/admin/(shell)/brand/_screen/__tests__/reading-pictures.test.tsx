import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PictureBody } from '@open-lms/contracts';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { BrandScreen } from '../BrandScreen';
import { COPY, PICTURE_NAMES, resetNameOf } from '../copy';
import { shrinkFor } from '../shrink';
import { whyNot } from '../why-not';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({
  changeLookAction: vi.fn(),
  changePictureAction: vi.fn(),
  changeThemeAction: vi.fn(),
}));
vi.mock('../shrink', () => ({ shrinkFor: vi.fn() }));
vi.mock('../why-not', () => ({ whyNot: vi.fn() }));

const NONE: BrandView = {
  name: null,
  look: null,
  theme: null,
  logo: null,
  background: null,
  signIn: null,
  icon: null,
  adminHome: null,
};
const THEMES = [{ id: 'atlas', name: 'Atlas', picture: '/standard.webp' }] as const;
const LOGO = COPY.yourLogo;
const HOME = PICTURE_NAMES.background;

const show = (current: Partial<BrandView> = {}) =>
  renderInTheme(
    <BrandScreen
      current={{ ...NONE, ...current }}
      themes={THEMES}
      fallback="atlas"
      logo="/original.svg"
    />,
  );
const bodyOf = (data: string): PictureBody => ({ contentType: 'image/webp', data });
const shown = (data: string) => `data:image/webp;base64,${data}`;
const rowOf = (name: string) =>
  screen.getByText(name).closest<HTMLElement>('[data-over]') as HTMLElement;
const sourceOf = (name: string) => rowOf(name).querySelector('img')?.getAttribute('src');
const waits = () => screen.getByRole('status', { name: COPY.state }).textContent;
const said = () => screen.queryByText(COPY.unreadable);

/** Drops a file on a picture. It is read once the test says so, as this picture or as none. */
async function drop(name: string) {
  let end: (body: PictureBody | null) => void = () => undefined;
  vi.mocked(shrinkFor).mockReturnValueOnce(
    new Promise((resolve) => {
      end = resolve;
    }),
  );
  const file = new File(['x'], 'picture.png', { type: 'image/png' });
  await act(async () => {
    fireEvent.drop(rowOf(name), { dataTransfer: { files: [file] } });
  });
  return (data: string | null) => act(async () => end(data === null ? null : bodyOf(data)));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(whyNot).mockResolvedValue('unreadable');
});
afterEach(cleanup);

it('ends with the file chosen last, also when the one before takes longer to read', async () => {
  show();
  const [first, second] = [await drop(LOGO), await drop(LOGO)];
  await second('BBBB');
  expect(sourceOf(LOGO)).toBe(shown('BBBB'));
  await first('AAAA');
  expect(sourceOf(LOGO)).toBe(shown('BBBB'));
});

it('shows nothing of the first file while the second is still being read', async () => {
  show();
  const [first, second] = [await drop(LOGO), await drop(LOGO)];
  await first('AAAA');
  expect(rowOf(LOGO).querySelector('[data-spinner-ring]')).toBeTruthy();
  expect(rowOf(HOME).querySelector('[data-spinner-ring]')).toBeNull();
  expect([sourceOf(LOGO), waits()]).toEqual(['/original.svg', '']);
  await second('BBBB');
  expect(rowOf(LOGO).querySelector('[data-spinner-ring]')).toBeNull();
  expect(sourceOf(LOGO)).toBe(shown('BBBB'));
});

it('stays reset when a file was still being read', async () => {
  show({ logo: '/logo?v=1' });
  const end = await drop(LOGO);
  await userEvent.click(screen.getByRole('button', { name: 'Change Logo' }));
  await userEvent.click(screen.getByRole('button', { name: resetNameOf('logo') }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await end('AAAA');
  expect([sourceOf(LOGO), waits()]).toEqual([
    '/original.svg',
    `1 change is not live yet: ${COPY.logo}`,
  ]);
});

it('says nothing about a file that cannot be read once another took its place', async () => {
  show();
  const [first, second] = [await drop(LOGO), await drop(LOGO)];
  await second('BBBB');
  await first(null);
  expect([sourceOf(LOGO), said()]).toEqual([shown('BBBB'), null]);
});

it('still says why the file chosen last could not be read', async () => {
  show();
  const [first, second] = [await drop(LOGO), await drop(LOGO)];
  await second(null);
  await first('AAAA');
  expect(sourceOf(LOGO)).toBe('/original.svg');
  await waitFor(() => expect(said()).not.toBeNull());
});

it('reads the logo and another picture apart from each other', async () => {
  show({ background: '/home?v=1' });
  const [logo, home] = [await drop(LOGO), await drop(HOME)];
  await userEvent.click(screen.getByRole('button', { name: 'Change learner home picture' }));
  await userEvent.click(screen.getByRole('button', { name: resetNameOf('background') }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await logo('AAAA');
  await home('HHHH');
  expect([sourceOf(LOGO), sourceOf(HOME)]).toEqual([shown('AAAA'), undefined]);
});
