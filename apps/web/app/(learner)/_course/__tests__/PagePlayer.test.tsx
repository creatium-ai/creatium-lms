import { bookDoc } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { confirmFinished, launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../ItemView';
import { LessonsIn, type LessonFrameProps } from '../look';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readOutline: vi.fn(),
  confirmFinished: vi.fn(),
  launchItem: vi.fn(),
}));

const PAGE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const content = { kind: 'page', pageId: PAGE, completionRule: 'on_confirm' } as const;
const page = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read these words' }] }],
} as const;
const answer = () => ({ ...itemAnswer({ content, attempt: attemptProgress() }), page }) as never;

const Frame = ({ title, children }: LessonFrameProps) => (
  <section aria-label={title}>{children}</section>
);

const show = (isFramed = false) => {
  const source = changed(outline(), (item) =>
    item.id === ITEMS.pricing
      ? ({ ...item, kind: 'page', completion: { rule: 'on_confirm' } } as MyItem)
      : item,
  );
  const paths = { signInPath: null, signOutPath: null };
  return act(async () => {
    const item = <ItemView outline={source} itemId={ITEMS.pricing} paths={paths} />;
    renderInTheme(isFramed ? <LessonsIn frame={Frame}>{item}</LessonsIn> : item);
  });
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  window.history.replaceState(null, '', '/');
  [launchItem, confirmFinished].forEach((call) => vi.mocked(call).mockReset());
  vi.mocked(readOutline).mockReset().mockResolvedValue({ ok: true, data: outline() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens by itself, once, under its title', async () => {
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: answer() });
  await show();
  const words = await screen.findByText('Read these words');
  const title = screen.getByRole('heading', { level: 1 });
  expect(title.compareDocumentPosition(words)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(launchItem).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'I have finished' })).toBeTruthy();
});

it('shows what it is called in the frame of a theme, too', async () => {
  vi.mocked(launchItem).mockResolvedValue({ ok: true, data: answer() });
  await show(true);
  await screen.findByText('Read these words');
  const frame = screen.getByRole('region');
  expect(frame.textContent).toContain(frame.getAttribute('aria-label'));
  expect(screen.getByRole('button', { name: 'I have finished' })).toBeTruthy();
});

it('can be opened again when no answer came', async () => {
  vi.mocked(launchItem)
    .mockResolvedValueOnce({
      ok: false,
      failure: { code: 'internal', status: 500, requestId: null },
    })
    .mockResolvedValue({ ok: true, data: answer() });
  await show();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  });
  expect(await screen.findByText('Read these words')).toBeTruthy();
});

const branching = bookDoc([
  {
    id: 'start',
    title: 'A customer calls',
    level: 1,
    content: [],
    choices: [{ label: 'Listen', to: 'end' }],
  },
  { id: 'end', title: 'The call is over', level: 1, content: [] },
]);
const toTheEnd = async () => {
  vi.mocked(launchItem).mockResolvedValue({
    ok: true,
    data: { ...itemAnswer({ content, attempt: attemptProgress() }), page: branching } as never,
  });
  await show();
  const listen = await screen.findByRole('button', { name: 'Listen' });
  expect(confirmFinished).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(listen);
  });
};

it('is done at the ending of a branching page, without a press', async () => {
  const completedAt = '2026-12-06T10:00:00.000Z';
  vi.mocked(confirmFinished).mockResolvedValue({
    ok: true,
    data: attemptProgress({ progress: 1, completedAt }),
  });
  await toTheEnd();
  expect(confirmFinished).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'I have finished' })).toBeNull();
});

it('can be tried again there when it did not save', async () => {
  vi.mocked(confirmFinished).mockResolvedValue({
    ok: false,
    failure: { code: 'internal', status: 500, requestId: null },
  });
  await toTheEnd();
  expect(await screen.findByText('That did not save. Try again.')).toBeTruthy();
  expect(confirmFinished).toHaveBeenCalledOnce();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'I have finished' }));
  });
  expect(confirmFinished).toHaveBeenCalledTimes(2);
});
