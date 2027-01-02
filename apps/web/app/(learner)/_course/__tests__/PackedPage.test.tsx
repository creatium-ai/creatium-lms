import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scormAnswer } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, inOrder, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import { launchItem, readItemPage, readOutline } from '../../_client/learner-api';
import { CallsFrom, LEARNER_CALLS } from '../calls';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  readItemPage: vi.fn(),
  launchItem: vi.fn(),
}));

const says = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] }) as const;
const START = 'Start the lesson';
const answers = (...content: unknown[]) =>
  vi.mocked(readItemPage).mockResolvedValue({
    ok: true,
    data: { page: { type: 'doc', content } },
  } as never);

const attemptAt = {
  attemptId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  timeSpentSeconds: 60,
  startedAt: '2026-12-28T09:00:00.000Z',
  lastActivityAt: '2026-12-28T09:00:00.000Z',
  completedAt: null,
};

const show = (given: object = {}) => {
  const source = changed(outline(), (item) =>
    item.id === ITEMS.game ? { ...item, hasPage: true, ...given } : item,
  );
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    renderInTheme(<ItemView outline={source} itemId={ITEMS.game} paths={paths} />);
  });
};
const follows = (one: Element, other: Element) =>
  one.compareDocumentPosition(other) === Node.DOCUMENT_POSITION_FOLLOWING;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  [launchItem, readItemPage].forEach((call) => vi.mocked(call).mockReset());
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the words with the package in its place, and starts nothing by itself', async () => {
  answers(says('Read this first'), { type: 'package' }, says('And this after'));
  await show();
  const before = await screen.findByText('Read this first');
  const start = screen.getByRole('button', { name: START });
  expect(follows(before, start)).toBe(true);
  expect(follows(start, screen.getByText('And this after'))).toBe(true);
  expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
  expect(launchItem).not.toHaveBeenCalled();
  vi.mocked(launchItem).mockReturnValue(new Promise(() => undefined));
  fireEvent.click(start);
  // It asks the other tabs first whether it is open there.
  await waitFor(() => expect(launchItem).toHaveBeenCalledOnce(), { timeout: 5000 });
});

it('shows the picture of the course on the package, with how far the learner is', async () => {
  answers(says('Read this first'), { type: 'package' });
  await show({ state: 'in_progress', attempt: { ...attemptAt, progress: 0.4 } });
  await screen.findByText('Read this first');
  const start = screen.getByRole('button', { name: 'Continue the lesson' });
  const cover = start.parentElement as HTMLElement;
  expect(cover.querySelector('img')).not.toBeNull();
  expect(within(cover).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  expect(within(cover).queryByText('Done')).toBeNull();
});

it('says on the picture that the package is done, without a line that is full', async () => {
  answers({ type: 'package' });
  await show({ state: 'completed', attempt: { ...attemptAt, progress: 1 } });
  const again = await screen.findByRole('button', { name: 'Open the lesson again' });
  const cover = again.parentElement as HTMLElement;
  expect(within(cover).getByText('Done')).toBeDefined();
  expect(within(cover).queryByRole('progressbar')).toBeNull();
});

it('has the package after the words where the page does not say its place', async () => {
  answers(says('Only words'));
  await show();
  const words = await screen.findByText('Only words');
  expect(follows(words, screen.getByRole('button', { name: START }))).toBe(true);
});

it('can be opened again when no answer came', async () => {
  const failure = { code: 'internal', status: 500, requestId: null };
  vi.mocked(readItemPage).mockResolvedValueOnce({ ok: false, failure });
  await show();
  answers(says('Here now'), { type: 'package' });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
  expect(
    follows(await screen.findByText('Here now'), screen.getByRole('button', { name: START })),
  ).toBe(true);
  expect(launchItem).not.toHaveBeenCalled();
});

const packaged = (hasPage: boolean) =>
  changed(outline(), (item) => (item.id === ITEMS.game ? { ...item, hasPage } : item));
const paths = { signInPath: null, signOutPath: null };

it('keeps the mounted package when the outline loses its words', async () => {
  answers(says('Read this first'));
  const page = renderInTheme(
    <ItemView outline={packaged(true)} itemId={ITEMS.game} paths={paths} />,
  );
  const start = await screen.findByRole('button', { name: START });
  page.rerender(<ItemView outline={packaged(false)} itemId={ITEMS.game} paths={paths} />);
  expect(screen.getByRole('button', { name: START })).toBe(start);
});

it('keeps the launched frame if removed words return with a new package position', async () => {
  answers(says('Original words'), { type: 'package' });
  const item = { id: ITEMS.game, title: 'Pricing game' };
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: { ...scormAnswer(), item } });
  const page = renderInTheme(
    <ItemView outline={packaged(true)} itemId={ITEMS.game} paths={paths} />,
  );
  fireEvent.click(await screen.findByRole('button', { name: START }));
  await waitFor(() => expect(document.querySelector('iframe')).not.toBeNull(), { timeout: 5000 });
  const frame = document.querySelector('iframe');

  page.rerender(<ItemView outline={packaged(false)} itemId={ITEMS.game} paths={paths} />);
  answers({ type: 'package' }, says('New words after the package'));
  await act(async () => {
    page.rerender(<ItemView outline={packaged(true)} itemId={ITEMS.game} paths={paths} />);
  });

  expect(document.querySelector('iframe')).toBe(frame);
  expect(screen.getByText('Original words')).toBeTruthy();
  expect(readItemPage).toHaveBeenCalledOnce();
  expect(launchItem).toHaveBeenCalledOnce();
});

it('refreshes the outline after a stale page 404 before showing a package without words', async () => {
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  vi.mocked(readOutline).mockResolvedValue({ ok: true, data: packaged(false) });
  await show();
  expect(await screen.findByRole('button', { name: START })).toBeTruthy();
  expect(readOutline).toHaveBeenCalledOnce();
  expect(launchItem).not.toHaveBeenCalled();
});

it('keeps the retry message and offers an explicit launch during a page outage', async () => {
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 503, requestId: null },
  });
  await show();
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.getByText('Lesson notes could not be loaded.')).toBeTruthy();
  const start = screen.getByRole('button', { name: START });
  expect(launchItem).not.toHaveBeenCalled();
  const item = { id: ITEMS.game, title: 'Pricing game' };
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: { ...scormAnswer(), item } });
  fireEvent.click(start);
  await waitFor(() => expect(document.querySelector('iframe')).not.toBeNull(), { timeout: 5000 });
  const frame = document.querySelector('iframe');

  answers(says('Recovered words'), { type: 'package' });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  const recovered = await screen.findByText('Recovered words');
  expect(document.querySelectorAll('iframe')).toHaveLength(1);
  expect(document.querySelector('iframe')).toBe(frame);
  expect(follows(frame!, recovered)).toBe(true);
  expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
  expect(launchItem).toHaveBeenCalledOnce();
});

it('keeps a pending launch when lesson notes recover before the package opens', async () => {
  vi.mocked(readItemPage).mockResolvedValueOnce({
    ok: false,
    failure: { code: 'internal', status: 503, requestId: null },
  });
  const launch = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
  vi.mocked(launchItem).mockReturnValue(launch.promise);
  await show();
  fireEvent.click(await screen.findByRole('button', { name: START }));
  await waitFor(() => expect(launchItem).toHaveBeenCalledOnce());

  answers(says('Recovered words'), { type: 'package' });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  const recovered = await screen.findByText('Recovered words');
  expect(document.querySelector('iframe')).toBeNull();
  expect(readItemPage).toHaveBeenCalledTimes(2);

  const item = { id: ITEMS.game, title: 'Pricing game' };
  await act(async () => {
    launch.resolve({ ok: true, data: { ...scormAnswer(), item } });
  });
  await waitFor(() => expect(document.querySelectorAll('iframe')).toHaveLength(1), {
    timeout: 5000,
  });
  expect(follows(document.querySelector('iframe')!, recovered)).toBe(true);
  expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
  expect(launchItem).toHaveBeenCalledOnce();
});

it('removes the fallback start when retry returns 404 after an unsuccessful launch', async () => {
  const unavailable = { code: 'internal', status: 503, requestId: null };
  const missing = { code: 'not_found', status: 404, requestId: null };
  vi.mocked(readItemPage)
    .mockResolvedValueOnce({ ok: false, failure: unavailable })
    .mockResolvedValue({ ok: false, failure: missing });
  vi.mocked(readOutline).mockResolvedValue({ ok: true, data: packaged(true) });
  vi.mocked(launchItem).mockResolvedValue({ ok: false, failure: unavailable });
  await show();
  fireEvent.click(await screen.findByRole('button', { name: START }));
  await waitFor(() => expect(launchItem).toHaveBeenCalledOnce(), { timeout: 5000 });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(readOutline).toHaveBeenCalledOnce());
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: START })).toBeNull();
});

it('keeps the existing preview behavior on a page outage', async () => {
  const { startWithoutPage: _learnerOnly, ...calls } = LEARNER_CALLS;
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 503, requestId: null },
  });
  renderInTheme(
    <CallsFrom value={calls}>
      <ItemView outline={packaged(true)} itemId={ITEMS.game} paths={paths} />
    </CallsFrom>,
  );
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: START })).toBeNull();
});

it('shows the lock after a page 404 when the refreshed lesson is locked', async () => {
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  vi.mocked(readOutline).mockResolvedValue({ ok: true, data: inOrder(packaged(false)) });
  await show();
  expect(await screen.findByText('This lesson is not open yet')).toBeTruthy();
  expect(screen.queryByRole('button', { name: START })).toBeNull();
  expect(launchItem).not.toHaveBeenCalled();
});

it('does not offer a launch when the refreshed outline refuses access', async () => {
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  vi.mocked(readOutline).mockResolvedValue({
    ok: false,
    failure: { code: 'not_enrolled', status: 403, requestId: null },
  });
  await show();
  expect(readOutline).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: START })).toBeNull();
  expect(launchItem).not.toHaveBeenCalled();
});

it('offers a manual retry if the refreshed outline still has words', async () => {
  vi.mocked(readItemPage).mockResolvedValue({
    ok: false,
    failure: { code: 'not_found', status: 404, requestId: null },
  });
  vi.mocked(readOutline).mockResolvedValue({ ok: true, data: packaged(true) });
  await show();
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(readItemPage).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: START })).toBeNull();
  expect(readOutline).toHaveBeenCalledOnce();
  expect(launchItem).not.toHaveBeenCalled();
});
