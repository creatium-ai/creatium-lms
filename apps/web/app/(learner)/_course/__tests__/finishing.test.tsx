import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { AttemptProgress, MyCourse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, COURSE_ID, linkCourse, packageCourse } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { changed, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import {
  confirmFinished,
  launch,
  launchItem,
  readCourse,
  readOutline,
  type ClientResult,
} from '../../_client/learner-api';
import { CourseView } from '../CourseView';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readCourse: vi.fn(),
  readOutline: vi.fn(),
  confirmFinished: vi.fn(),
  launch: vi.fn(),
  launchItem: vi.fn(),
}));

const DONE = '2026-12-05T10:00:00.000Z';
const FINISHED = 'I have finished';
const COMPLETED = 'Course completed';
const NOT_SAVED = 'That did not save. Try again.';
const UNKNOWN = 'We could not confirm completion. Try again.';
const PATHS = { signInPath: null, signOutPath: null };
const done = attemptProgress({ completedAt: DONE, progress: 1 });
const started = linkCourse('on_confirm', { state: 'in_progress', attempt: attemptProgress() });
const finished = linkCourse('on_confirm', { state: 'completed', completedAt: DONE, attempt: done });
const LOST = { ok: false, failure: { code: 'offline', status: 0, requestId: null } } as const;

/** An answer that comes when the test says so. */
function later<T>() {
  let come = (_answer: T): void => undefined;
  const answer = new Promise<T>((resolve) => (come = resolve));
  return { answer, come: (value: T) => act(async () => come(value)) };
}
const show = (course: MyCourse = started) =>
  renderInTheme(<CourseView course={course} paths={PATHS} />);
const finish = () =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name: FINISHED })));

const form = () => screen.getByRole('button', { name: /^Open the page/ }).closest('form')!;

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  resetNavigation(`/courses/${COURSE_ID}`);
  [readCourse, readOutline, confirmFinished, launch, launchItem].forEach((call) =>
    vi.mocked(call).mockReset(),
  );
  vi.mocked(readCourse).mockResolvedValue({ ok: true, data: started });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('"I have finished" without an answer', () => {
  beforeEach(() => void vi.mocked(confirmFinished).mockResolvedValue(LOST));

  it('shows it as finished when the server has it', async () => {
    vi.mocked(readCourse).mockResolvedValue({ ok: true, data: finished });
    show();
    await finish();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('says so when the server does not have it', async () => {
    show();
    await finish();
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    expect(screen.getByRole('button', { name: FINISHED })).toBeTruthy();
  });

  it('drops the pages kept for Back once the learner leaves, as nobody knows', async () => {
    vi.mocked(readCourse).mockResolvedValue(LOST);
    const { unmount } = show();
    await finish();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(navigation.refresh).not.toHaveBeenCalled();
    unmount();
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('checks again on request after losing both answers', async () => {
    vi.mocked(readCourse)
      .mockResolvedValueOnce(LOST)
      .mockResolvedValueOnce({ ok: true, data: finished });
    show();
    await finish();
    expect(screen.getByText(UNKNOWN)).toBeTruthy();
    expect(confirmFinished).toHaveBeenCalledTimes(1);
    await finish();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(screen.queryByText(UNKNOWN)).toBeNull();
    expect(confirmFinished).toHaveBeenCalledTimes(2);
  });
});

describe('a learner who has left before the answer', () => {
  it.each<[string, ClientResult<AttemptProgress>]>([
    ['it is saved', { ok: true, data: done }],
    ['no answer comes', LOST],
  ])('gets no old page with Back: %s', async (_name, result) => {
    const answer = later<ClientResult<AttemptProgress>>();
    vi.mocked(confirmFinished).mockReturnValue(answer.answer);
    const { unmount } = show();
    await finish();
    unmount();
    navigation.refresh.mockClear();
    await answer.come(result);
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('nor does one who only opened the lesson', async () => {
    const answer = later<never>();
    vi.mocked(launchItem).mockReturnValue(answer.answer);
    const source = changed(outline(), (item) =>
      item.id === ITEMS.pricing ? ({ ...item, kind: 'page' } as typeof item) : item,
    );
    const { unmount } = renderInTheme(
      <ItemView outline={source} itemId={ITEMS.pricing} paths={PATHS} />,
    );
    unmount();
    await answer.come({ ok: true, data: { attempt: attemptProgress() } } as never);
    expect(navigation.refresh).toHaveBeenCalled();
  });
});

describe('a learner who leaves a course that has begun without an answer', () => {
  it('gets no old page with Back after a launch that got lost', async () => {
    vi.mocked(launch).mockResolvedValue(LOST);
    const { unmount } = show(packageCourse('scorm'));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Start/ })));
    // It first asks the other tabs whether one of them plays this course.
    expect(await screen.findByText(/no connection|could not/i)).toBeTruthy();
    expect(launch).toHaveBeenCalled();
    expect(navigation.refresh).not.toHaveBeenCalled();
    unmount();
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('nor after a page that opens in a tab of its own', () => {
    const { unmount } = show(linkCourse('on_open'));
    fireEvent.submit(form());
    unmount();
    expect(navigation.refresh).toHaveBeenCalled();
  });
});

describe('a course that was asked for before the learner finished', () => {
  it('does not undo the finish when it arrives after it', async () => {
    const old = later<ClientResult<MyCourse>>();
    vi.mocked(readCourse)
      .mockResolvedValueOnce({ ok: true, data: started })
      .mockReturnValueOnce(old.answer);
    vi.mocked(confirmFinished).mockResolvedValue({ ok: true, data: done });
    show(linkCourse('on_confirm'));
    fireEvent.submit(form());
    // Coming back to the tab says so twice, and each time the course is read.
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await finish();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    await old.come({ ok: true, data: started });
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(screen.queryByRole('button', { name: FINISHED })).toBeNull();
  });
});
