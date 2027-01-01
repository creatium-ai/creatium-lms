import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LaunchResultResponse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, COURSE_ID, LAUNCH_ID, launchedCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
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
const SIGN_IN = '/auth/sign-in';
const SAVE_AGAIN = 'Save again';
const COMPLETED = 'Course completed';
const SCORE = /Practice score/;
const REPORT = {
  type: 'coach:assessments-skill-report',
  data: { analytics: { status: 'ready', skill_report: { avg_skill_score: 8 } } },
};

type Result = ClientResult<LaunchResultResponse>;
const refused = (code: string, status: number) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});
const SIGNED_OUT = refused('unauthenticated', 401);
const SAVED: Result = {
  ok: true,
  data: {
    attempt: attemptProgress({ progress: 1, completedAt: DONE }),
    score: 0.8,
    recordedAt: DONE,
  },
};
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const frame = () => document.querySelector('iframe');
const saveAgain = () => screen.queryByRole('button', { name: SAVE_AGAIN });

/** A coach is open, and what it reports is answered with these, one after the other. */
async function reportedWith(answers: readonly Result[], signInPath: string | null = SIGN_IN) {
  answers.forEach((answer) => vi.mocked(sendLaunchResult).mockResolvedValueOnce(answer));
  const paths = { signInPath, signOutPath: null };
  renderInTheme(<CourseView course={launchedCourse('coach')} paths={paths} />);
  await press('Start coaching');
  const source = frame()?.contentWindow;
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data: REPORT, origin: SITE, source }));
  });
}

/** True when the browser would ask before it closes the tab. */
const asksBeforeLeaving = (): boolean =>
  !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

const reveal = vi.fn();

beforeEach(() => {
  // As in Chrome, where it answers with a promise.
  Element.prototype.scrollIntoView = reveal.mockReset().mockResolvedValue(undefined);
  resetNavigation(`/courses/${COURSE_ID}`);
  vi.mocked(readCourse)
    .mockReset()
    .mockResolvedValue({ ok: true, data: launchedCourse('coach') });
  vi.mocked(sendLaunchResult).mockReset();
  vi.mocked(launchPractice)
    .mockReset()
    .mockResolvedValue({
      ok: true,
      data: { launchId: LAUNCH_ID, launchUrl: `${SITE}/session/a`, signedPacket: 'a.b.c' },
    });
});
afterEach(cleanup);

describe('keyboard focus after Save again', () => {
  const offline = refused('offline', 0);
  const unsure = refused('not_found', 404);
  it.each([
    { from: 'signed out', first: SIGNED_OUT, reply: SAVED, target: 'Close' },
    { from: 'offline again', first: offline, reply: offline, target: SAVE_AGAIN },
    { from: 'still signed out', first: SIGNED_OUT, reply: SIGNED_OUT, target: SAVE_AGAIN },
    { from: 'changed account', first: SIGNED_OUT, reply: unsure, target: SAVE_AGAIN },
    {
      from: 'closed course',
      first: SIGNED_OUT,
      reply: refused('access_ended', 403),
      target: 'Close',
    },
  ])('returns to $target after $from', async ({ first, reply, target }) => {
    await reportedWith([first]);
    let settle: (answer: Result) => void = () => undefined;
    vi.mocked(sendLaunchResult).mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
    screen.getByRole('button', { name: SAVE_AGAIN }).focus();
    await userEvent.keyboard('{Enter}');
    expect(saveAgain()).toBeNull();
    await act(async () => settle(reply));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: target }));
    expect(sendLaunchResult).toHaveBeenCalledTimes(2);
  });
});

describe('a result whose sign-in ended', () => {
  it('stays on the page, and a new sign-in in a new tab leads to the list', async () => {
    await reportedWith([SIGNED_OUT]);
    expect(frame()).not.toBeNull();
    expect(screen.getByText(/sign-in ended before your result was saved/)).toBeTruthy();
    expect(screen.getByText('Your result is not saved.').getAttribute('role')).toBe('status');
    const link = screen.getByRole('link', { name: 'Sign in in a new tab' });
    expect(link.getAttribute('href')).toBe(`${SIGN_IN}?returnTo=%2Fcourses`);
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('is brought into view: on a phone the coach fills the screen', async () => {
    await reportedWith([SIGNED_OUT]);
    expect(reveal).toHaveBeenCalledWith({ block: 'center' });
    expect(reveal.mock.contexts[0]).toHaveProperty('textContent', expect.stringMatching(/sign-in/));
  });

  it('is saved as it was, once the learner is signed in again', async () => {
    await reportedWith([SIGNED_OUT, SIGNED_OUT, SAVED]);
    await press(SAVE_AGAIN);
    expect(saveAgain()).not.toBeNull();
    await press(SAVE_AGAIN);
    expect(sendLaunchResult).toHaveBeenLastCalledWith(LAUNCH_ID, { score: 0.8 });
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(screen.getByText(/Practice score: 80%/)).toBeTruthy();
    expect(launchPractice).toHaveBeenCalledTimes(1);
  });

  it('is sent once for two quick presses', async () => {
    await reportedWith([SIGNED_OUT]);
    let answer: (result: Result) => void = () => undefined;
    vi.mocked(sendLaunchResult).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await press(SAVE_AGAIN);
    expect(saveAgain()).toBeNull();
    await act(async () => answer(SAVED));
    expect(sendLaunchResult).toHaveBeenCalledTimes(2);
  });

  it('can be sent again after an answer that got lost', async () => {
    await reportedWith([SIGNED_OUT, refused('offline', 0), SAVED]);
    await press(SAVE_AGAIN);
    expect(screen.getByText(/We could not confirm your result was saved/)).toBeTruthy();
    await press(SAVE_AGAIN);
    expect(screen.getByText(COMPLETED)).toBeTruthy();
  });

  it('offers no link where there is no sign-in to lead to', async () => {
    await reportedWith([SIGNED_OUT], null);
    expect(screen.queryByRole('link', { name: /Sign in/ })).toBeNull();
    expect(saveAgain()).not.toBeNull();
  });

  it('is asked about before the tab closes, until it is saved', async () => {
    await reportedWith([SIGNED_OUT, SAVED]);
    expect(asksBeforeLeaving()).toBe(true);
    await press(SAVE_AGAIN);
    expect(asksBeforeLeaving()).toBe(false);
  });
});

describe('a result sent after a new sign-in, but refused', () => {
  it.each([
    ['not_found', 404],
    ['not_registered', 403],
    ['company_changed', 409],
  ])('says who or what may be the reason on %s, and shows no result', async (code, status) => {
    await reportedWith([SIGNED_OUT, refused(code, status), SAVED]);
    await press(SAVE_AGAIN);
    expect(screen.getByText(/somebody else is signed in now/)).toBeTruthy();
    expect(screen.getByText(/started again since/)).toBeTruthy();
    expect(screen.queryByText(SCORE)).toBeNull();
    expect(screen.queryByText(COMPLETED)).toBeNull();
    const link = screen.getByRole('link', { name: 'Open My courses in a new tab' });
    expect(link.getAttribute('href')).toBe('/courses');

    screen.getByRole('button', { name: SAVE_AGAIN }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText(COMPLETED)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));
  });
});

describe('a result of a course that has closed meanwhile', () => {
  it.each(['access_ended', 'not_enrolled', 'course_not_published'])(
    'says so plainly on %s, with nothing to press again',
    async (code) => {
      await reportedWith([SIGNED_OUT, refused(code, 403)]);
      await press(SAVE_AGAIN);
      expect(screen.getByText(/has closed for you/)).toBeTruthy();
      expect(saveAgain()).toBeNull();
      expect(asksBeforeLeaving()).toBe(false);

      vi.mocked(readCourse).mockResolvedValue(refused(code, 403));
      await press('Close');
      expect(frame()).toBeNull();
      expect(screen.queryByRole('button', { name: 'Start coaching' })).toBeNull();
    },
  );
});
