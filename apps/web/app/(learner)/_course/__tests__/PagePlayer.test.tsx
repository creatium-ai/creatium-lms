import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { explainPage } from '../../_client/explain-page';
import { confirmFinished, launchItem, readOutline } from '../../_client/learner-api';
import { ItemView } from '../ItemView';
import { LessonsIn, type LessonFrameProps } from '../look';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/explain-page', () => ({ explainPage: vi.fn() }));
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
  [launchItem, confirmFinished, explainPage].forEach((call) => vi.mocked(call).mockReset());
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

describe('the lesson in short', () => {
  const EXPLAIN = { name: 'Explain this lesson' };
  const press = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name }));
    });
  const words = (text: string) => ({
    page: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
  });
  const open = async (more: object = {}) => {
    const data = { ...(answer() as object), canExplain: true, ...more } as never;
    vi.mocked(launchItem).mockResolvedValue({ ok: true, data });
    await show();
    await screen.findByText(/^Read these/);
  };
  const failure = (code: string, status: number) => ({
    ok: false as const,
    failure: { code, status, requestId: null },
  });

  it('is not offered when the server does not say so', async () => {
    await open({ canExplain: false });
    expect(screen.queryByRole('button', EXPLAIN)).toBeNull();
  });

  it('is asked for once, on a press, and can be hidden and shown', async () => {
    await open();
    expect(explainPage).not.toHaveBeenCalled();
    vi.mocked(explainPage).mockResolvedValue({ ok: true, data: { paragraphs: ['One point.'] } });
    await press(EXPLAIN.name);
    expect(screen.getByText('One point.')).toBeTruthy();
    expect(screen.getByText(/Written by AI/)).toBeTruthy();
    await press('Hide the explanation');
    expect(screen.queryByText('One point.')).toBeNull();
    await press('Show the explanation');
    expect(screen.getByText('One point.')).toBeTruthy();
    expect(explainPage).toHaveBeenCalledOnce();
    expect(vi.mocked(explainPage).mock.calls[0]?.[0]).toMatch(
      new RegExp(`/items/${ITEMS.pricing}$`),
    );
  });

  it('is not asked for again when the lesson is opened again, unless it was changed', async () => {
    vi.mocked(explainPage).mockResolvedValue({ ok: true, data: { paragraphs: ['Kept.'] } });
    await open(words('Read these first'));
    await press(EXPLAIN.name);
    cleanup();
    await open(words('Read these first'));
    expect(screen.queryByText('Kept.')).toBeNull();
    await press('Show the explanation');
    expect(screen.getByText('Kept.')).toBeTruthy();
    expect(explainPage).toHaveBeenCalledOnce();
    cleanup();
    await open(words('Read these now'));
    expect(screen.getByRole('button', EXPLAIN)).toBeTruthy();
  });

  it('says why there is none, and can be asked again', async () => {
    await open(words('Read these later'));
    vi.mocked(explainPage)
      .mockResolvedValueOnce(failure('too_many_requests', 429))
      .mockResolvedValueOnce(failure('internal', 500));
    await press(EXPLAIN.name);
    expect(screen.getByRole('alert').textContent).toMatch(/in a few minutes/);
    await press(EXPLAIN.name);
    expect(screen.getByRole('alert').textContent).toMatch(/did not work/);
    expect(screen.getByText('Read these later')).toBeTruthy();
  });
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
