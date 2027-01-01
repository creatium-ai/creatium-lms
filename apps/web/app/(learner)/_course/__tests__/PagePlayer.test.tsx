import { bookDoc, type PageDoc } from '@open-lms/contracts';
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
import { playableOf } from '../outline-model';
import { PagePlayer } from '../PagePlayer';
import type { LivePlayable } from '../use-course';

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
const page: PageDoc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read these words' }] }],
};
const answer = (attempt = attemptProgress()) => itemAnswer({ content, attempt, page });

const Frame = ({ title, children }: LessonFrameProps) => (
  <section aria-label={title}>{children}</section>
);

const paths = { signInPath: null, signOutPath: null };
const lesson = (attempt: MyItem['attempt']): MyItem => {
  const state = attempt ? 'in_progress' : 'not_started';
  return {
    id: ITEMS.pricing,
    title: 'Pricing',
    description: null,
    durationSeconds: null,
    linkHost: null,
    kind: 'page',
    completion: { rule: 'on_confirm' },
    attempt,
    state: attempt?.completedAt ? 'completed' : state,
  };
};

const view = (attempt: MyItem['attempt'] = null) => {
  const source = changed(outline(), (item) => (item.id === ITEMS.pricing ? lesson(attempt) : item));
  return <ItemView outline={source} itemId={ITEMS.pricing} paths={paths} />;
};

const show = (isFramed = false) => {
  return act(async () => {
    const item = view();
    renderInTheme(isFramed ? <LessonsIn frame={Frame}>{item}</LessonsIn> : item);
  });
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation('/');
  window.history.replaceState(null, '', '/');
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

it('accepts the first launch if the outline already shows its attempt', async () => {
  const first = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
  vi.mocked(launchItem).mockReturnValueOnce(first.promise);
  const { rerender } = renderInTheme(view());
  rerender(view(attemptProgress()));
  await act(async () => first.resolve({ ok: true, data: answer() }));
  expect(await screen.findByText('Read these words')).toBeTruthy();
  expect(launchItem).toHaveBeenCalledOnce();
});

it('does not start another attempt after leaving a refreshed lesson', async () => {
  const first = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
  vi.mocked(launchItem)
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue({ ok: true, data: answer() });
  const { rerender, unmount } = renderInTheme(view(attemptProgress()));
  rerender(view(attemptProgress({ attemptId: crypto.randomUUID() })));
  unmount();
  await act(async () => first.resolve({ ok: true, data: answer() }));
  expect(launchItem).toHaveBeenCalledOnce();
});

it('keeps a replacement lesson visible when the old one comes back missing', async () => {
  const first = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
  const active = attemptProgress({ attemptId: crypto.randomUUID() });
  vi.mocked(launchItem)
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue({ ok: true, data: answer(active) });
  const single = (id: string, attempt: MyItem['attempt']) => {
    const source = outline({
      itemCounts: { total: 1, completed: 0 },
      modules: [{ id: ITEMS.game, title: 'Module', items: [{ ...lesson(attempt), id }] }],
    });
    return <ItemView outline={source} itemId={id} paths={paths} />;
  };
  const { rerender } = renderInTheme(single(ITEMS.pricing, attemptProgress()));
  rerender(single(ITEMS.objections, active));
  await screen.findByText('Read these words');
  await act(async () =>
    first.resolve({ ok: false, failure: { code: 'not_found', status: 404, requestId: null } }),
  );
  expect(screen.getByText('Read these words')).toBeTruthy();
  expect(launchItem).toHaveBeenCalledTimes(2);
});

it.each(['success', 'refusal'])(
  'keeps the new attempt after an earlier launch returns a %s',
  async (reply) => {
    const next = attemptProgress({ attemptId: crypto.randomUUID() });
    const first = Promise.withResolvers<Awaited<ReturnType<typeof launchItem>>>();
    vi.mocked(launchItem)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ ok: true, data: answer(next) });
    vi.mocked(confirmFinished).mockResolvedValue({
      ok: true,
      data: { ...next, completedAt: '2026-12-09T12:01:00.000Z', progress: 1 },
    });
    const { rerender } = renderInTheme(view(attemptProgress()));
    expect(launchItem).toHaveBeenCalledOnce();
    rerender(view(next));
    await act(async () =>
      first.resolve(
        reply === 'success'
          ? { ok: true, data: answer() }
          : { ok: false, failure: { code: 'not_found', status: 404, requestId: null } },
      ),
    );
    await screen.findByText('Read these words');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'I have finished' }));
    });
    expect(confirmFinished).toHaveBeenCalledWith(next.attemptId);
    expect(launchItem).toHaveBeenCalledTimes(2);
  },
);

it('reads the page without replacing a completion that arrived during launch', async () => {
  const first = Promise.withResolvers<Awaited<ReturnType<LivePlayable['launch']>>>();
  const launch = vi.fn(() => first.promise);
  const took = vi.fn();
  const live = {
    launch,
    took,
    at: ITEMS.pricing,
    picture: '',
    refresh: vi.fn(),
    read: vi.fn(),
    fail: vi.fn(),
  };
  const draw = (completedAt: string | null) => {
    const course = playableOf(
      outline(),
      lesson(attemptProgress({ completedAt, progress: completedAt ? 1 : 0 })),
    );
    return <PagePlayer live={{ ...live, course }} paths={paths} />;
  };
  const { rerender } = renderInTheme(draw(null));
  rerender(draw('2026-12-09T12:01:00.000Z'));
  await act(async () => first.resolve({ ok: true, data: answer() }));
  expect(await screen.findByText('Read these words')).toBeTruthy();
  expect(took).not.toHaveBeenCalled();
  expect(launch).toHaveBeenCalledOnce();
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
