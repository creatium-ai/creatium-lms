import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import type { BrandView } from '../../../../../_api/brand';
import { STANDARD_LOOK } from '../../../../../_brand/palette';
import { changeLookAction, changePictureAction, changeThemeAction } from '../actions';
import { BrandScreen } from '../BrandScreen';
import type { BrandResult } from '../change';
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

const PICTURELESS = { logo: null, background: null, signIn: null, icon: null, adminHome: null };
const NONE: BrandView = { name: null, look: null, theme: null, ...PICTURELESS };
const WITH_A: BrandView = { ...NONE, logo: '/logo?v=a' };
const THEMES = [
  { id: 'atlas', name: 'Atlas', picture: null },
  { id: 'paper', name: 'Paper', picture: null },
  { id: 'studio', name: 'Room', picture: null },
] as const;
const A = { contentType: 'image/webp', data: 'AAAA' } as const;
const B = { contentType: 'image/webp', data: 'BBBB' } as const;
const LOGO_WAITS = `1 change is not live yet: ${COPY.logo}`;

/** An answer that comes when the test says so. */
function later<T>() {
  let give: (value: T) => void = () => undefined;
  const answer = new Promise<T>((resolve) => {
    give = resolve;
  });
  return { answer, give: (value: T) => act(async () => give(value)) };
}

const show = (current: BrandView = NONE) =>
  renderInTheme(
    <BrandScreen current={current} themes={THEMES} fallback="atlas" logo="/original.svg" />,
  );
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const waits = () => screen.getByRole('status', { name: COPY.state }).textContent;
const marks = () =>
  screen.queryAllByText(COPY.notLive).filter((mark) => !mark.closest('[data-live-state]')).length;
const canPublish = () =>
  screen.queryByRole<HTMLButtonElement>('button', { name: COPY.publish })?.disabled === false;
const logo = () =>
  screen.getByText(COPY.yourLogo).closest('[data-over]')?.querySelector('img')?.getAttribute('src');
const chosen = ({ data }: { data: string }) => `data:image/webp;base64,${data}`;
const choose = () =>
  userEvent.upload(
    screen.getByLabelText(`Change ${COPY.yourLogo}`, { selector: 'input' }),
    new File(['x'], 'logo.png', { type: 'image/png' }),
  );
const sent = () => vi.mocked(changePictureAction).mock.calls;

/** Logo A is chosen and on its way, and its answer comes later. */
async function publishingA(current?: BrandView) {
  const answer = later<BrandResult>();
  vi.mocked(changePictureAction).mockReturnValueOnce(answer.answer);
  vi.mocked(shrinkFor).mockResolvedValueOnce(A);
  show(current);
  await choose();
  await waitFor(() => expect(logo()).toBe(chosen(A)));
  await press(COPY.publish);
  await waitFor(() => expect(sent()).toEqual([['logo', A]]));
  return answer;
}

/** Another Publish sends exactly this, and then all is live. */
async function publishesNext(body: typeof B | null, brand: BrandView) {
  vi.mocked(changePictureAction).mockClear();
  vi.mocked(changePictureAction).mockResolvedValueOnce({ kind: 'done', brand });
  await press(COPY.publish);
  await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
  expect(sent()).toEqual([['logo', body]]);
  expect([canPublish(), marks()]).toEqual([false, 0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'failed' });
  vi.mocked(changeThemeAction).mockResolvedValue({ kind: 'failed' });
});
afterEach(cleanup);

it('keeps a logo that was chosen while another was published', async () => {
  const answer = await publishingA();
  vi.mocked(shrinkFor).mockResolvedValueOnce(B);
  await choose();
  await waitFor(() => expect(logo()).toBe(chosen(B)));
  await answer.give({ kind: 'done', brand: WITH_A });
  expect(logo()).toBe(chosen(B));
  expect([waits(), marks()]).toEqual([LOGO_WAITS, 1]);
  expect(screen.queryByText(COPY.published)).toBeNull();
  await publishesNext(B, { ...NONE, logo: '/logo?v=b' });
  expect(logo()).toBe('/logo?v=b');
});

it('keeps a logo that is still being read when the other is published', async () => {
  const answer = await publishingA();
  const read = later<typeof B>();
  vi.mocked(shrinkFor).mockReturnValueOnce(read.answer);
  await choose();
  await answer.give({ kind: 'done', brand: WITH_A });
  // What is live is said at once. The next one counts when it is read.
  expect([logo(), waits()]).toEqual(['/logo?v=a', '']);
  expect(screen.getByText(COPY.published)).toBeTruthy();
  await read.give(B);
  expect([logo(), waits(), marks()]).toEqual([chosen(B), LOGO_WAITS, 1]);
  await publishesNext(B, { ...NONE, logo: '/logo?v=b' });
});

it('still says why a file could not be read once the logo before it is published', async () => {
  const answer = await publishingA();
  vi.mocked(shrinkFor).mockResolvedValueOnce(null);
  vi.mocked(whyNot).mockResolvedValueOnce('unreadable');
  await choose();
  await waitFor(() => expect(screen.getByText(COPY.unreadable)).toBeTruthy());
  await answer.give({ kind: 'done', brand: WITH_A });
  expect(screen.getByText(COPY.unreadable)).toBeTruthy();
  expect([logo(), waits(), canPublish()]).toEqual(['/logo?v=a', '', false]);
});

it.each([
  ['none was in use', NONE],
  ['another was in use', { ...NONE, logo: '/logo?v=0' }],
])('goes back to no logo when Reset was pressed meanwhile and %s', async (_when, current) => {
  const answer = await publishingA(current);
  await press('Change Logo');
  await press(resetNameOf('logo'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect([logo(), waits()]).toEqual(['/original.svg', LOGO_WAITS]);
  await answer.give({ kind: 'done', brand: WITH_A });
  expect([logo(), waits(), marks()]).toEqual(['/original.svg', LOGO_WAITS, 1]);
  await publishesNext(null, NONE);
  expect(logo()).toBe('/original.svg');
});

it('has nothing left to publish when Reset was pressed and the logo was not saved', async () => {
  const answer = await publishingA();
  await press('Change Logo');
  await press(resetNameOf('logo'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await answer.give({ kind: 'failed' });
  expect([logo(), waits(), marks()]).toEqual(['/original.svg', '', 0]);
  expect(canPublish()).toBe(false);
});

it('has the later logo when the first could not be published', async () => {
  const answer = await publishingA();
  vi.mocked(shrinkFor).mockResolvedValueOnce(B);
  await choose();
  await waitFor(() => expect(logo()).toBe(chosen(B)));
  await answer.give({ kind: 'failed' });
  expect([logo(), waits(), marks()]).toEqual([chosen(B), LOGO_WAITS, 1]);
  await publishesNext(B, { ...NONE, logo: '/logo?v=b' });
});

it.each(['failed', 'unreachable'] as const)(
  'waits for the replacement logo when retrying a publish (%s)',
  async (kind) => {
    const answer = await publishingA();
    const read = later<typeof B>();
    vi.mocked(shrinkFor).mockReturnValueOnce(read.answer);
    await choose();
    expect(shrinkFor).toHaveBeenCalledTimes(2);
    await answer.give({ kind });

    vi.mocked(changePictureAction).mockResolvedValueOnce({
      kind: 'done',
      brand: { ...NONE, logo: '/logo?v=b' },
    });
    expect(canPublish()).toBe(true);
    await press(COPY.publish);
    expect(sent()).toEqual([['logo', A]]);
    const pending = screen.getByRole('button', { name: COPY.publishing });
    expect(pending.getAttribute('aria-busy')).toBe('true');
    await userEvent.click(pending);
    expect(sent()).toEqual([['logo', A]]);

    await read.give(B);
    await waitFor(() => expect(screen.getByText(COPY.published)).toBeTruthy());
    expect(sent()).toEqual([
      ['logo', A],
      ['logo', B],
    ]);
    expect(logo()).toBe('/logo?v=b');
    expect([waits(), marks(), canPublish()]).toEqual(['', 0, false]);
  },
);

it('keeps an unrelated picture as a draft when its read finishes during a retry', async () => {
  const answer = await publishingA();
  const logoRead = later<typeof B>();
  const homeRead = later<typeof A>();
  vi.mocked(shrinkFor).mockReturnValueOnce(logoRead.answer).mockReturnValueOnce(homeRead.answer);
  await choose();
  await userEvent.upload(
    screen.getByLabelText('Change ' + PICTURE_NAMES.background, { selector: 'input' }),
    new File(['home'], 'home.png', { type: 'image/png' }),
  );
  await answer.give({ kind: 'failed' });

  const withB = { ...NONE, logo: '/logo?v=b' };
  vi.mocked(changePictureAction)
    .mockResolvedValueOnce({ kind: 'done', brand: withB })
    .mockResolvedValueOnce({ kind: 'done', brand: { ...withB, background: '/home?v=a' } });
  await press(COPY.publish);
  await homeRead.give(A);
  await logoRead.give(B);

  expect(sent()).toEqual([
    ['logo', A],
    ['logo', B],
  ]);
  expect(logo()).toBe('/logo?v=b');
  expect(canPublish()).toBe(true);
  expect(waits()).toContain(PICTURE_NAMES.background);
});

it('does not retry with a stale logo when the replacement cannot be read', async () => {
  const answer = await publishingA();
  const read = later<null>();
  vi.mocked(shrinkFor).mockReturnValueOnce(read.answer);
  vi.mocked(whyNot).mockResolvedValueOnce('unreadable');
  await choose();
  await answer.give({ kind: 'failed' });
  await press(COPY.publish);

  await read.give(null);
  expect(screen.getByText(COPY.unreadable)).toBeTruthy();
  expect(sent()).toEqual([['logo', A]]);
  expect([waits(), canPublish()]).toEqual([LOGO_WAITS, true]);
});

it('keeps edits made during the retry as drafts', async () => {
  const answer = await publishingA();
  const read = later<typeof B>();
  vi.mocked(shrinkFor).mockReturnValueOnce(read.answer);
  await choose();
  await answer.give({ kind: 'failed' });
  await press(COPY.publish);
  await userEvent.click(radio('Navy and orange'));

  await read.give(B);
  expect(screen.getByText(COPY.publishAgain)).toBeTruthy();
  expect(sent()).toEqual([['logo', A]]);
  expect(logo()).toBe(chosen(B));
  expect(canPublish()).toBe(true);
});

const NAVY = { mainColor: '#1F3A68', accentColor: '#E07A3F' };
const sentLater = (check: () => void) => waitFor(check, { timeout: 3000 });

it.each([
  ['another color', 'Plum and coral', { mainColor: '#6B2D5C', accentColor: '#E88D7D' }],
  ['the color that was in use', 'Teal and gold', STANDARD_LOOK],
])('saves %s that was chosen while one was being saved', async (_which, name, look) => {
  const answer = later<BrandResult>();
  vi.mocked(changeLookAction).mockReturnValueOnce(answer.answer);
  show();
  await userEvent.click(radio('Navy and orange'));
  await sentLater(() => expect(changeLookAction).toHaveBeenCalledOnce());
  await userEvent.click(radio(name));
  vi.mocked(changeLookAction).mockResolvedValueOnce({ kind: 'done', brand: { ...NONE, look } });
  await answer.give({ kind: 'done', brand: { ...NONE, look: NAVY } });
  expect([radio(name).checked, waits(), canPublish()]).toEqual([true, '', false]);
  expect(screen.getByText(COPY.saving)).toBeTruthy();
  expect(await screen.findByText(COPY.saved, {}, { timeout: 3000 })).toBeTruthy();
  expect(vi.mocked(changeLookAction).mock.calls).toEqual([
    [NAVY, undefined, [STANDARD_LOOK]],
    [look, undefined, [NAVY]],
  ]);
});

it.each([
  ['another theme', 'Paper', 'paper'],
  ['the theme that was in use', 'Atlas', 'atlas'],
] as const)('saves %s that was chosen while one was being saved', async (_which, name, theme) => {
  const answer = later<BrandResult>();
  vi.mocked(changeThemeAction).mockReturnValueOnce(answer.answer);
  show();
  await userEvent.click(radio('Room'));
  await sentLater(() => expect(changeThemeAction).toHaveBeenCalledOnce());
  await userEvent.click(radio(name));
  vi.mocked(changeThemeAction).mockResolvedValueOnce({ kind: 'done', brand: { ...NONE, theme } });
  await answer.give({ kind: 'done', brand: { ...NONE, theme: 'studio' } });
  expect([radio(name).checked, waits()]).toEqual([true, '']);
  await sentLater(() =>
    expect(vi.mocked(changeThemeAction).mock.calls).toEqual([
      ['studio', [null]],
      [theme, ['studio']],
    ]),
  );
});

it('saves a color only after the logo that is being published, and publishes only the logo', async () => {
  const answer = await publishingA();
  vi.mocked(changeLookAction).mockResolvedValue({ kind: 'done', brand: { ...WITH_A, look: NAVY } });
  await userEvent.click(radio('Navy and orange'));
  await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
  expect(changeLookAction).not.toHaveBeenCalled();
  await answer.give({ kind: 'done', brand: WITH_A });
  await sentLater(() => expect(changeLookAction).toHaveBeenCalledOnce());
  expect(sent()).toHaveLength(1);
  expect(logo()).toBe('/logo?v=a');
});
