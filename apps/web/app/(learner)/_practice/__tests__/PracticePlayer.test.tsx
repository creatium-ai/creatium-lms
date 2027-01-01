import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LaunchResultResponse, MyCourse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, COURSE_ID, LAUNCH_ID, launchedCourse } from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import {
  launchPractice,
  readCourse,
  sendLaunchResult,
  type ClientResult,
} from '../../_client/learner-api';
import { CourseView } from '../../_course/CourseView';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readCourse: vi.fn(),
  launchPractice: vi.fn(),
  sendLaunchResult: vi.fn(),
}));

const DONE = '2026-12-05T10:00:00.000Z';
const SITE = 'https://coach.example.org';
const ADDRESS = `${SITE}/session/a?embed=true`;
const START = 'Start coaching';
const PATHS = { signInPath: null, signOutPath: null };
const COMPLETED = 'Course completed';
const UNCONFIRMED = /We could not confirm your result was saved/;

const refused = (code: string, status: number) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});
const launches = (launchUrl = ADDRESS, signedPacket: string | null = 'a.b.c') =>
  vi.mocked(launchPractice).mockResolvedValue({
    ok: true,
    data: { launchId: LAUNCH_ID, launchUrl, signedPacket },
  });
const saved = (score: number | null): ClientResult<LaunchResultResponse> => ({
  ok: true,
  data: { attempt: attemptProgress({ progress: 1, completedAt: DONE }), score, recordedAt: DONE },
});
const show = (course: MyCourse = launchedCourse('coach')) =>
  renderInTheme(<CourseView course={course} paths={PATHS} />);
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const frame = () => document.querySelector('iframe');

function inside(): Window {
  const found = frame()?.contentWindow;
  if (!found) {
    throw new Error('nothing is framed');
  }
  return found;
}

/** The framed page says something to the page around it. */
const says = (data: object, from: { origin?: string; source?: Window } = {}) =>
  act(async () => {
    const { origin = SITE, source = inside() } = from;
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  });
const ENDED = { type: 'coach:session-ended', data: { status: 'complete' } };
const REPORT = {
  type: 'coach:assessments-skill-report',
  data: { analytics: { status: 'ready', skill_report: { avg_skill_score: 8 } } },
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation(`/courses/${COURSE_ID}`);
  vi.mocked(readCourse)
    .mockReset()
    .mockResolvedValue({ ok: true, data: launchedCourse('coach') });
  vi.mocked(launchPractice).mockReset();
  vi.mocked(sendLaunchResult).mockReset().mockResolvedValue(saved(null));
  launches();
});
afterEach(cleanup);

describe('a coach course before it starts', () => {
  it('launches and frames nothing while it is drawn', () => {
    show();
    expect(launchPractice).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves focus elsewhere when a practice cover is refreshed', () => {
    const { rerender } = show();
    const back = screen.getByRole('link', { name: 'My courses' });
    back.focus();
    rerender(
      <CourseView
        course={launchedCourse('coach', { state: 'completed', completedAt: DONE })}
        paths={PATHS}
      />,
    );
    expect(screen.getByRole('button', { name: 'Talk again' })).toBeTruthy();
    expect(document.activeElement).toBe(back);
  });

  it('names the button after the kind, and after a completion', () => {
    show(launchedCourse('roleplay'));
    expect(screen.getByRole('button', { name: 'Start roleplay' })).toBeTruthy();
    cleanup();
    show(launchedCourse('coach', { state: 'completed', completedAt: DONE }));
    expect(screen.getByRole('button', { name: 'Talk again' })).toBeTruthy();
  });
});

describe('a coach that is open', () => {
  beforeEach(async () => {
    show();
    await press(START);
  });

  it('is framed under the course’s name, and takes the focus', () => {
    expect(frame()?.src).toBe(ADDRESS);
    expect(frame()?.title).toBe('Giving feedback');
    expect(document.activeElement).toBe(frame());
    expect(frame()?.getAttribute('sandbox')).not.toContain('allow-top-navigation');
  });

  it('is handed the packet once it is ready, addressed to its own site', async () => {
    const post = vi.spyOn(inside(), 'postMessage').mockImplementation(() => undefined);
    await says({ type: 'coach:ready' });
    const start = { type: 'coach:init', data: { metadata: { lms_packet: 'a.b.c' } } };
    expect(post.mock.calls).toEqual([[start, SITE]]);
  });

  it('hears nobody else', async () => {
    const post = vi.spyOn(inside(), 'postMessage').mockImplementation(() => undefined);
    await says({ type: 'coach:ready' }, { origin: 'https://evil.example.org' });
    await says(REPORT, { source: window });
    expect(post).not.toHaveBeenCalled();
    expect(sendLaunchResult).not.toHaveBeenCalled();
  });

  it('completes the course at the end, then takes the score', async () => {
    await says(ENDED);
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, {});
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(frame()).not.toBeNull();

    vi.mocked(sendLaunchResult).mockResolvedValue(saved(0.8));
    await says(REPORT);
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, { score: 0.8 });
    expect(screen.getByText(/Practice score: 80%/)).toBeTruthy();
  });

  it('saves a late score without losing earlier skills', async () => {
    const objectives = [{ objective: 'Listening', lo_confidence_score: 9 }];
    await says({
      ...REPORT,
      data: { analytics: { status: 'ready', skill_report: { objectives } } },
    });
    await says(REPORT);
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, {
      score: 0.8,
      skills: [{ name: 'Listening', score: 0.9 }],
    });
  });

  it('does not call a saved score unsaved when only later skills are lost', async () => {
    await says(REPORT);
    vi.mocked(sendLaunchResult).mockResolvedValueOnce(refused('offline', 0));
    const objectives = [{ objective: 'Listening', lo_confidence_score: 9 }];
    await says({
      ...REPORT,
      data: { analytics: { status: 'ready', skill_report: { objectives } } },
    });
    expect(sendLaunchResult).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(UNCONFIRMED)).toBeNull();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
  });

  it('still says so when a score that came after the end is lost', async () => {
    await says(ENDED);
    vi.mocked(sendLaunchResult).mockResolvedValueOnce(refused('offline', 0));
    await says(REPORT);
    expect(screen.getByText(UNCONFIRMED)).toBeTruthy();
  });

  it('sends the same news once', async () => {
    await says(REPORT);
    await says(REPORT);
    await says(ENDED);
    expect(sendLaunchResult).toHaveBeenCalledTimes(1);
  });

  it('offers to save again when the result is unconfirmed', async () => {
    vi.mocked(sendLaunchResult).mockResolvedValueOnce(refused('offline', 0));
    await says(REPORT);
    expect(screen.getByText(UNCONFIRMED)).toBeTruthy();
    expect(screen.queryByText(COMPLETED)).toBeNull();

    vi.mocked(sendLaunchResult).mockResolvedValue(saved(0.8));
    await press('Save again');
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, { score: 0.8 });
    expect(screen.queryByText(UNCONFIRMED)).toBeNull();
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(document.activeElement).toBe(frame());
  });

  it.each(['Close', 'the session'])(
    'leaves focus on %s after a delayed keyboard retry',
    async (where) => {
      let answer: (result: ClientResult<LaunchResultResponse>) => void = () => undefined;
      vi.mocked(sendLaunchResult)
        .mockResolvedValueOnce(refused('internal', 500))
        .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      await says(REPORT);
      const again = screen.getByRole('button', { name: 'Save again' });
      again.focus();
      await userEvent.keyboard('{Enter}');
      const close = screen.getByRole('button', { name: 'Close' });
      if (where === 'the session') {
        frame()?.focus();
      }
      await act(async () => answer(saved(0.8)));
      expect(document.activeElement).toBe(where === 'Close' ? close : frame());
      expect(sendLaunchResult).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/Practice score: 80%/)).toBeTruthy();
    },
  );

  it('waits for the end to save before the score, and a score that fails can be sent again', async () => {
    let endSaves: (result: ClientResult<LaunchResultResponse>) => void = () => undefined;
    vi.mocked(sendLaunchResult)
      .mockReturnValueOnce(new Promise((resolve) => (endSaves = resolve)))
      .mockResolvedValueOnce(refused('offline', 0));
    await says(ENDED);
    await says(REPORT);
    expect(sendLaunchResult).toHaveBeenCalledTimes(1);

    await act(async () => endSaves(saved(null)));
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, { score: 0.8 });
    expect(await screen.findByText(UNCONFIRMED)).toBeTruthy();

    vi.mocked(sendLaunchResult).mockResolvedValue(saved(0.8));
    await press('Save again');
    expect(sendLaunchResult).toHaveBeenCalledTimes(3);
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, { score: 0.8 });
    expect(await screen.findByText(/Practice score: 80%/)).toBeTruthy();
  });

  it('stays open while a result is saved, so one that fails can be sent again', async () => {
    let answer: (result: ClientResult<LaunchResultResponse>) => void = () => undefined;
    vi.mocked(sendLaunchResult).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const close = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Close' });
    await says(REPORT);
    expect(close().disabled).toBe(true);

    await act(async () => answer(refused('offline', 0)));
    expect(screen.getByRole('button', { name: 'Save again' })).toBeTruthy();
    expect(close().disabled).toBe(false);
  });

  it('says when the course was opened again somewhere else', async () => {
    vi.mocked(sendLaunchResult).mockResolvedValue(refused('not_found', 404));
    await says(ENDED);
    expect(screen.getByText(/opened again somewhere else/)).toBeTruthy();
  });

  it('gives way to the page guard when the account was turned off', async () => {
    vi.mocked(sendLaunchResult).mockResolvedValue(refused('deactivated', 403));
    await says(ENDED);
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('saves nothing when the session broke', async () => {
    await says({ type: 'coach:session-ended', data: { status: 'error' } });
    expect(sendLaunchResult).not.toHaveBeenCalled();
    expect(screen.getByText(/ended early/)).toBeTruthy();
  });

  it('closes back to its cover and puts keyboard focus on Start coaching', async () => {
    screen.getByRole('button', { name: 'Close' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(frame()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: START }));
  });
});

it('returns keyboard focus to Practice again in a completed roleplay', async () => {
  const course = launchedCourse('roleplay', { state: 'completed', completedAt: DONE });
  vi.mocked(readCourse).mockResolvedValue({ ok: true, data: course });
  show(course);
  await press('Practice again');
  screen.getByRole('button', { name: 'Close' }).focus();
  await userEvent.keyboard('{Enter}');
  expect(frame()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Practice again' }));
});

describe('a coach that was left', () => {
  it('drops the pages kept for Back, which show it as not started', async () => {
    const { unmount } = show();
    await press(START);
    expect(navigation.refresh).not.toHaveBeenCalled();
    unmount();
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it.each([
    ['is saved', saved(null)],
    ['gets no answer', refused('offline', 0)],
  ])('drops them again once its result %s', async (_name, result) => {
    let answer: (result: ClientResult<LaunchResultResponse>) => void = () => undefined;
    vi.mocked(sendLaunchResult).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { unmount } = show();
    await press(START);
    await says(ENDED);
    unmount();
    navigation.refresh.mockClear();
    await act(async () => answer(result));
    expect(navigation.refresh).toHaveBeenCalled();
  });
});

describe('a coach that cannot open', () => {
  it.each(['launch_unavailable', 'not_found'])('says it is not set up on %s', async (code) => {
    vi.mocked(launchPractice).mockResolvedValue(refused(code, 409));
    show();
    await press(START);
    expect(screen.getByText(/not set up here yet/)).toBeTruthy();
    expect(readCourse).toHaveBeenCalled();
  });

  it('can be tried again after a fault', async () => {
    vi.mocked(launchPractice).mockResolvedValue(refused('internal', 500));
    show();
    await press(START);
    expect(screen.getByText('It could not start. Try again.')).toBeTruthy();
    launches();
    await press(START);
    expect(frame()).not.toBeNull();
  });

  it('never frames a page of this very site', async () => {
    launches(`${window.location.origin}/admin`);
    show();
    await press(START);
    expect(frame()).toBeNull();
    expect(screen.getByText(/not set up here yet/)).toBeTruthy();
  });
});
