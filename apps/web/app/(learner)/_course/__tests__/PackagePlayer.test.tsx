import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { LaunchResponse, MyCourse, ScormPlayerMessage } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentAnswer } from '../../../../test/content-package';
import {
  attemptProgress,
  cmi5Answer,
  CONTENT_ORIGIN,
  packageCourse,
  scormAnswer,
} from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { launch, readCourse } from '../../_client/learner-api';
import { openTabChannel, type TabMessage } from '../../_player/takeover';
import { CourseView } from '../CourseView';
import {
  CLOSE_QUESTION,
  COVER_NOTE,
  DONE_ON_OPEN,
  LAUNCH_PROBLEM,
  LOADING,
  STAGE_NOTE,
} from '../package-copy';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  // The real router is one object for as long as the page is.
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  readCourse: vi.fn(),
  launch: vi.fn(),
}));
vi.mock('../../_player/takeover', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_player/takeover')),
  openTabChannel: vi.fn(),
}));

const DONE = '2026-12-05T10:00:00.000Z';
const HOUR = 3_600_000;
const CLOSING = 3000;
const PATHS = { signInPath: null, signOutPath: null };
const START = 'Start the course';
const CONTINUE = 'Continue the course';

const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const show = (course: MyCourse = packageCourse('scorm')) =>
  renderInTheme(<CourseView course={course} paths={PATHS} />);
const launches = (data: LaunchResponse) => vi.mocked(launch).mockResolvedValue({ ok: true, data });
const reads = (over: Partial<MyCourse>) =>
  vi.mocked(readCourse).mockResolvedValue({ ok: true, data: packageCourse('scorm', over) });
/** Reads that answer, each with how far the learner is, only when the test says so. */
function slowReads(): ((progress: number) => Promise<void>)[] {
  const answers: ((progress: number) => Promise<void>)[] = [];
  vi.mocked(readCourse).mockImplementation(
    () =>
      new Promise((resolve) => {
        answers.push(async (progress) => {
          const attempt = attemptProgress({ progress });
          resolve({ ok: true, data: packageCourse('cmi5', { state: 'in_progress', attempt }) });
          await pass();
        });
      }),
  );
  return answers;
}
const refusal = (code: string, status: number) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});
const button = (name: string) => screen.getByRole('button', { name });
const frame = () => document.querySelector('iframe');
const percent = () =>
  screen.getByRole('progressbar', { name: 'Your progress' }).getAttribute('aria-valuenow');

async function start(name = START) {
  fireEvent.click(button(name));
  await pass();
}

type Said = ScormPlayerMessage extends infer M
  ? M extends unknown
    ? Omit<M, 'source'>
    : M
  : never;

/** The content's frame says something; `from` stands in for a page that only pretends to be it. */
async function says(message: Said, from: Partial<MessageEventInit> = {}) {
  const data = { source: 'open-lms-scorm', ...message };
  const source = frame()?.contentWindow;
  const event = new MessageEvent('message', { data, source, origin: CONTENT_ORIGIN, ...from });
  await act(async () => void window.dispatchEvent(event));
}

const online = (is: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(is);
  act(() => void window.dispatchEvent(new Event(is ? 'online' : 'offline')));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation();
  vi.mocked(openTabChannel).mockReset().mockReturnValue(null);
  vi.mocked(launch).mockReset();
  vi.mocked(readCourse).mockReset();
  launches(scormAnswer());
  reads({ state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a package course before it starts', () => {
  it('launches nothing while it is drawn', () => {
    show();
    expect(launch).not.toHaveBeenCalled();
    expect(frame()).toBeNull();
    expect(screen.getByText('Interactive course')).toBeTruthy();
  });

  it('launches once for two presses', async () => {
    show();
    fireEvent.click(button(START));
    await start();
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['offline', refusal('offline', 0)],
    ['busy', refusal('internal', 500)],
    ['not_set_up', refusal('content_unavailable', 503)],
  ] as const)('says why it did not start: %s', async (problem, answer) => {
    vi.mocked(launch).mockResolvedValueOnce(answer);
    show();
    await start();
    expect(screen.getByText(LAUNCH_PROBLEM[problem])).toBeTruthy();
    await start();
    expect(screen.queryByText(LAUNCH_PROBLEM[problem])).toBeNull();
    expect(frame()).not.toBeNull();
  });

  it('becomes the message when the learner may not open it', async () => {
    vi.mocked(launch).mockResolvedValue(refusal('not_enrolled', 403));
    show();
    await start();
    expect(screen.getByText('You are no longer enrolled in this course')).toBeTruthy();
  });
});

describe('a SCORM course in its frame', () => {
  it('opens the address of the launch, held to its own frame', async () => {
    show();
    await start();
    expect(frame()?.src).toBe(`${CONTENT_ORIGIN}/s/launch/`);
    expect(frame()?.title).toBe('Handling chemicals');
    expect(frame()?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(frame()?.getAttribute('sandbox')).toContain('allow-scripts');
    expect(frame()?.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    // Courses that save only as they unload lose that work without it.
    expect(frame()?.getAttribute('allow')).toContain('unload *');
    expect(frame()?.getAttribute('allow')).not.toContain('microphone');
    expect(document.activeElement).toBe(frame());
  });

  it('may use the microphone when Creatium made it, and still not the camera', async () => {
    launches(scormAnswer(true));
    show();
    await start();
    expect(frame()?.getAttribute('allow')).toContain('microphone');
    expect(frame()?.getAttribute('allow')).not.toContain('camera');
  });

  it('keeps progress when full screen fails and then works', async ({ onTestFinished }) => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'fullscreenEnabled');
    });
    show();
    await start();
    await says({ event: 'ready' });
    const content = frame() as HTMLIFrameElement;
    const request = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(undefined);
    content.requestFullscreen = request;

    await start('Full screen');
    expect(screen.getByText(STAGE_NOTE.fullscreen).closest('[role="status"]')).toBeTruthy();
    expect(frame()).toBe(content);
    await says({ event: 'stopped', reason: 'offline' });
    expect(screen.getByText(STAGE_NOTE.offline, { exact: false }).textContent).toContain(
      STAGE_NOTE.fullscreen,
    );
    await says({ event: 'saved' });
    await pass(10_000);
    expect(percent()).toBe('40');
    expect(screen.getByText(STAGE_NOTE.fullscreen)).toBeTruthy();

    await start('Full screen');
    expect(request).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(STAGE_NOTE.fullscreen)).toBeNull();
    expect(frame()).toBe(content);
    expect(percent()).toBe('40');
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('shows the server’s progress once the content saved, and the completion when it finished', async () => {
    show();
    await start();
    await says({ event: 'saved' });
    await says({ event: 'saved' });
    expect(readCourse).not.toHaveBeenCalled();
    await pass(10_000);
    expect(readCourse).toHaveBeenCalledTimes(1);
    expect(percent()).toBe('40');

    vi.mocked(readCourse).mockResolvedValue({
      ok: true,
      data: packageCourse('scorm', {
        completedAt: DONE,
        attempt: attemptProgress({ progress: 1, completedAt: DONE }),
      }),
    });
    await says({ event: 'finished' });
    await pass();
    expect(screen.getByText('Course completed')).toBeTruthy();
    expect(screen.getByText(STAGE_NOTE.finished)).toBeTruthy();
    expect(frame()).not.toBeNull();
  });

  it('shows the completion at once, while content that never finishes goes on', async () => {
    show();
    await start();
    await says({ event: 'saved' });
    vi.mocked(readCourse).mockResolvedValue({
      ok: true,
      data: packageCourse('scorm', {
        completedAt: DONE,
        attempt: attemptProgress({ progress: 1, completedAt: DONE }),
      }),
    });
    await says({ event: 'saved', completed: true });
    await pass();
    expect(readCourse).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Course completed')).toBeTruthy();
    expect(screen.queryByText(STAGE_NOTE.finished)).toBeNull();
    expect(frame()).not.toBeNull();
    await says({ event: 'saved' });
    await pass();
    expect(readCourse).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another origin', { origin: 'https://evil.example.com' }],
    ['another window', { source: window }],
    ['no window', { source: null }],
  ])('takes no word from %s', async (_who, from) => {
    show();
    await start();
    await says({ event: 'finished' }, from);
    await pass(5000);
    expect(readCourse).not.toHaveBeenCalled();
    expect(screen.queryByText(STAGE_NOTE.finished)).toBeNull();
  });

  it.each([
    ['superseded', 'elsewhere', 'Continue here'],
    ['ended', 'ended', CONTINUE],
    ['refused', 'refused', CONTINUE],
  ] as const)(
    'goes back to its start when the content stopped: %s',
    async (reason, note, again) => {
      show();
      await start();
      await says({ event: 'stopped', reason });
      expect(frame()).toBeNull();
      const said = screen.getByText(COVER_NOTE[note].text);
      expect(document.activeElement?.contains(said)).toBe(true);
      await start(again);
      expect(launch).toHaveBeenCalledTimes(2);
      expect(frame()).not.toBeNull();
    },
  );

  it('says a launch the server no longer knows has run out, when the course is still theirs', async () => {
    show();
    await start();
    await says({ event: 'stopped', reason: 'not_allowed' });
    await pass();
    expect(screen.getByText(COVER_NOTE.expired.text)).toBeTruthy();
  });

  it.each([
    ['not_enrolled', 403, 'You are no longer enrolled in this course'],
    ['course_not_published', 409, 'This course is not available right now'],
  ])('says so when the course is no longer theirs: %s', async (code, status, title) => {
    vi.mocked(readCourse).mockResolvedValue(refusal(code, status));
    show();
    await start();
    await says({ event: 'stopped', reason: 'not_allowed' });
    await pass();
    expect(screen.getByText(title)).toBeTruthy();
    expect(frame()).toBeNull();
  });

  it('checks the whole session when the company closes during a launch', async () => {
    show();
    await start();
    vi.mocked(readCourse).mockResolvedValue(refusal('company_closed', 403));
    await says({ event: 'stopped', reason: 'not_allowed' });
    await pass();
    expect(navigation.refresh).toHaveBeenCalled();
  });

  it('warns while nothing is saved, and stops once it is', async () => {
    show();
    await start();
    await says({ event: 'stopped', reason: 'offline' });
    expect(screen.getByText(STAGE_NOTE.offline)).toBeTruthy();
    await says({ event: 'saved' });
    expect(screen.queryByText(STAGE_NOTE.offline)).toBeNull();
    await says({ event: 'stopped', reason: 'too_large' });
    expect(screen.getByText(STAGE_NOTE.too_large)).toBeTruthy();
    expect(frame()).not.toBeNull();
  });

  it('says that it is loading, in a place a screen reader listens to, until it is there', async () => {
    show();
    await start();
    expect(screen.queryByText(LOADING)).toBeNull();
    const listened = screen.getAllByRole('status');
    await pass(400);
    expect(listened.some((place) => place.contains(screen.getByText(LOADING)))).toBe(true);
    // The page around the lesson is not the lesson.
    fireEvent.load(frame() as HTMLIFrameElement);
    expect(screen.getByText(LOADING)).toBeTruthy();
    await says({ event: 'ready' });
    expect(screen.queryByText(LOADING)).toBeNull();
    await pass(20_000);
    expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  });

  it('says nothing about loading when it opens at once', async () => {
    show();
    await start();
    await says({ event: 'ready' });
    await pass(20_000);
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  });

  it('offers a way out when the content stays silent', async () => {
    show();
    await start();
    await pass(10_000);
    expect(screen.getByText(STAGE_NOTE.slow)).toBeTruthy();
    expect(screen.queryByText(LOADING)).toBeNull();
    await says({ event: 'ready' });
    expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  });

  it('says the connection is the trouble, not that it is loading, once it knows', async () => {
    show();
    await start();
    online(false);
    await pass(400);
    expect(screen.getByText(STAGE_NOTE.offline)).toBeTruthy();
    expect(screen.queryByText(LOADING)).toBeNull();
  });
});

describe('content whose latest work has not reached the server', () => {
  const MAYBE_LOST = /Your latest work here may not have been saved\.$/;
  const CLOSE = 'Close the course';
  const question = () => screen.queryByRole('alertdialog');
  const answer = (name: string) =>
    fireEvent.click(within(question() as HTMLElement).getByRole('button', { name }));
  const waiting = async () => {
    show();
    await start();
    await says({ event: 'waiting' });
  };

  it('is closed only after a question, and says then what may be missing', async () => {
    await waiting();
    fireEvent.click(button(CLOSE));
    expect(within(question() as HTMLElement).getByText(CLOSE_QUESTION.waiting)).toBeTruthy();
    answer('Keep it open');
    await pass(CLOSING);
    expect(question()).toBeNull();
    expect(frame()).not.toBeNull();
    fireEvent.click(button(CLOSE));
    answer('Close anyway');
    await pass(CLOSING);
    expect(frame()).toBeNull();
    const said = screen.getByText(MAYBE_LOST);
    expect(said.textContent).toContain(COVER_NOTE.closed.text);
  });

  it('is asked about in other words when it is more than can be saved', async () => {
    show();
    await start();
    await says({ event: 'stopped', reason: 'too_large' });
    fireEvent.click(button(CLOSE));
    expect(within(question() as HTMLElement).getByText(CLOSE_QUESTION.too_large)).toBeTruthy();
  });

  it.each(['saved', 'finished'] as const)(
    'is still asked about when only what came before it is %s',
    async (event) => {
      show();
      await start();
      await says({ event: 'stopped', reason: 'too_large' });
      await says({ event: 'stopped', reason: 'offline' });
      await says({ event, unsaved: true });
      expect(screen.getByText(STAGE_NOTE.too_large)).toBeTruthy();
      expect(screen.queryByText(STAGE_NOTE.finished)).toBeNull();
      fireEvent.click(button(CLOSE));
      expect(within(question() as HTMLElement).getByText(CLOSE_QUESTION.too_large)).toBeTruthy();
      answer('Close anyway');
      await pass(CLOSING);
      expect(screen.getByText(MAYBE_LOST).textContent).toContain(COVER_NOTE.closed.text);
    },
  );

  it('is not called saved without a network either, once the content has finished', async () => {
    show();
    await start();
    await says({ event: 'stopped', reason: 'too_large' });
    await says({ event: 'finished', unsaved: true });
    online(false);
    expect(screen.queryByText(STAGE_NOTE.finished)).toBeNull();
    expect(screen.getByText(STAGE_NOTE.too_large)).toBeTruthy();
  });

  it('is still asked about while only a part of it is saved, and no more after the last', async () => {
    await waiting();
    await says({ event: 'stopped', reason: 'offline' });
    await says({ event: 'saved', waiting: true });
    // The connection works again.
    expect(screen.queryByText(STAGE_NOTE.offline)).toBeNull();
    fireEvent.click(button(CLOSE));
    expect(within(question() as HTMLElement).getByText(CLOSE_QUESTION.waiting)).toBeTruthy();
    // Another part must not take the question away from under the learner.
    await says({ event: 'saved', waiting: true });
    await pass(1000);
    expect(question()).not.toBeNull();
    await says({ event: 'saved' });
    await pass(1000);
    expect(question()).toBeNull();
    fireEvent.click(button(CLOSE));
    await pass(CLOSING);
    expect(screen.getByText(COVER_NOTE.closed.text)).toBeTruthy();
  });

  it('is asked about when the browser is offline, before a save was even tried', async () => {
    show();
    await start();
    online(false);
    fireEvent.click(button(CLOSE));
    expect(question()).not.toBeNull();
  });

  it.each(['saved', 'finished'] as const)(
    'closes at once after all when it is %s',
    async (event) => {
      await waiting();
      fireEvent.click(button(CLOSE));
      await says({ event });
      // The question fades out first.
      await pass(1000);
      expect(question()).toBeNull();
      fireEvent.click(button(CLOSE));
      expect(question()).toBeNull();
      await pass(CLOSING);
      expect(screen.getByText(COVER_NOTE.closed.text)).toBeTruthy();
    },
  );

  it.each([
    ['superseded', 'elsewhere'],
    ['ended', 'ended'],
  ] as const)('is named when the launch is over: %s', async (reason, note) => {
    show();
    await start();
    await says({ event: 'stopped', reason, unsaved: true });
    expect(screen.getByText(MAYBE_LOST).textContent).toContain(COVER_NOTE[note].text);
  });

  it('is named when the launch has run out', async () => {
    await waiting();
    await pass(12 * HOUR + CLOSING);
    expect(screen.getByText(MAYBE_LOST).textContent).toContain(COVER_NOTE.expired.text);
  });

  it('is not named twice when the note is about nothing else', async () => {
    show();
    await start();
    await says({ event: 'stopped', reason: 'refused', unsaved: true });
    expect(screen.getByText(COVER_NOTE.refused.text)).toBeTruthy();
  });

  it.each([
    ['not_enrolled', 403],
    ['course_not_published', 409],
  ])('is not called saved when the course is no longer theirs: %s', async (code, status) => {
    vi.mocked(readCourse).mockResolvedValue(refusal(code, status));
    show();
    await start();
    await says({ event: 'stopped', reason: 'not_allowed', unsaved: true });
    await pass();
    expect(screen.getByText(MAYBE_LOST)).toBeTruthy();
    expect(screen.queryByText(/is saved/)).toBeNull();
  });

  it('is forgotten with the next launch', async () => {
    await waiting();
    await says({ event: 'stopped', reason: 'superseded', unsaved: true });
    await start('Continue here');
    fireEvent.click(button(CLOSE));
    await pass(CLOSING);
    expect(screen.getByText(COVER_NOTE.closed.text)).toBeTruthy();
  });
});

describe('leaving the content', () => {
  it('empties the frame first, so the content can save, then reads what it saved', async () => {
    show();
    await start();
    const closed = frame();
    fireEvent.click(button('Close the course'));
    await pass();
    expect(frame()).toBe(closed);
    await pass(CLOSING);
    expect(frame()).toBeNull();
    expect(screen.getByText(COVER_NOTE.closed.text)).toBeTruthy();
    await pass(1000);
    expect(percent()).toBe('40');
    expect(button(CONTINUE)).toBeTruthy();
  });

  it('closes by itself shortly before the launch runs out', async () => {
    show();
    await start();
    await pass(11 * HOUR);
    expect(frame()).not.toBeNull();
    await pass(HOUR - 60_000 + CLOSING);
    expect(screen.getByText(COVER_NOTE.expired.text)).toBeTruthy();
  });

  it('closes at once for a computer that slept past the end', async () => {
    show();
    await start();
    vi.setSystemTime(Date.now() + 13 * HOUR);
    act(() => void window.dispatchEvent(new Event('focus')));
    await pass(CLOSING);
    expect(screen.getByText(COVER_NOTE.expired.text)).toBeTruthy();
  });

  it('lets go when another tab opens the course, after saving', async () => {
    let hear: (message: TabMessage) => void = () => undefined;
    const post = vi.fn();
    const listen = (handler: typeof hear) => ((hear = handler), () => undefined);
    show();
    await start();
    cleanup();
    vi.mocked(openTabChannel).mockReturnValue({ tab: 'this', post, listen, close: vi.fn() });
    show();
    fireEvent.click(button(START));
    await pass(300);
    expect(frame()).not.toBeNull();
    post.mockClear();
    await act(async () => hear({ type: 'taking', from: 'other' }));
    expect(post.mock.calls).toEqual([['busy']]);
    await pass(CLOSING);
    expect(post).toHaveBeenLastCalledWith('released');
    expect(screen.getByText(COVER_NOTE.taken_over.text)).toBeTruthy();
  });

  it('has Courses read anew after the learner left with the content open', async () => {
    const page = show();
    await start();
    navigation.refresh.mockClear();
    page.unmount();
    await pass(1000);
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('a cmi5 course', () => {
  beforeEach(() => void launches(cmi5Answer()));

  it('plays in the frame, and is read every five seconds and on the way back', async () => {
    show(packageCourse('cmi5'));
    await start();
    fireEvent.load(frame() as HTMLIFrameElement);
    expect(frame()?.src).toContain(`${CONTENT_ORIGIN}/cmi5/play/launch/index.html`);
    await pass(5001);
    expect(readCourse).toHaveBeenCalledTimes(1);
    expect(percent()).toBe('40');
    act(() => void window.dispatchEvent(new Event('focus')));
    await pass(500);
    expect(readCourse).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  });

  it('shows the completion soon after it was saved, and is then read every half minute', async () => {
    show(packageCourse('cmi5'));
    await start();
    const attempt = attemptProgress({ progress: 1, completedAt: DONE });
    reads({ state: 'completed', completedAt: DONE, attempt });
    await pass(5001);
    expect(percent()).toBe('100');
    expect(screen.getByText('Course completed')).toBeTruthy();
    expect(frame()).not.toBeNull();
    await pass(29_000);
    expect(readCourse).toHaveBeenCalledTimes(1);
    await pass(1001);
    expect(readCourse).toHaveBeenCalledTimes(2);
  });

  it('is not read while the page is out of view', async () => {
    show(packageCourse('cmi5'));
    await start();
    const inView = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await pass(20_000);
    expect(readCourse).not.toHaveBeenCalled();
    inView.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await pass(500);
    expect(readCourse).toHaveBeenCalledTimes(1);
  });

  it('has one read on its way at a time when the server is slow', async () => {
    const answers = slowReads();
    show(packageCourse('cmi5'));
    await start();
    await pass(12_000);
    expect(readCourse).toHaveBeenCalledTimes(1);
    await answers[0]?.(0.4);
    expect(percent()).toBe('40');
    await pass(5000);
    expect(readCourse).toHaveBeenCalledTimes(2);
  });

  it('keeps what a new launch said when a read from before it answers late', async () => {
    const answers = slowReads();
    show(packageCourse('cmi5'));
    await start();
    await pass(5001);
    fireEvent.click(button('Close the course'));
    await pass(CLOSING);
    const again = cmi5Answer();
    launches({ ...again, attempt: attemptProgress({ progress: 0.8 }) });
    await start(CONTINUE);
    expect(percent()).toBe('80');
    await answers[0]?.(0.4);
    expect(percent()).toBe('80');
  });

  it('is loading until the frame has its page, as this content says nothing itself', async () => {
    show(packageCourse('cmi5'));
    await start();
    await pass(400);
    expect(screen.getByText(LOADING)).toBeTruthy();
    await pass(10_000);
    expect(screen.getByText(STAGE_NOTE.slow)).toBeTruthy();
    fireEvent.load(frame() as HTMLIFrameElement);
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  });

  it('keeps the content when only the sign-in ended', async () => {
    vi.mocked(readCourse).mockResolvedValue(refusal('unauthenticated', 401));
    show(packageCourse('cmi5'));
    await start();
    await pass(5001);
    expect(readCourse).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
    fireEvent.click(button('Close the course'));
    await pass(CLOSING + 1000);
    expect(screen.getByText('You are signed out')).toBeTruthy();
  });

  it('says when the browser is offline, and when it is back', async () => {
    show(packageCourse('cmi5'));
    await start();
    online(false);
    // Nothing tells whether this content sends its work again, so it is not promised.
    expect(screen.getByText(STAGE_NOTE.offline_untold)).toBeTruthy();
    expect(screen.queryByText(STAGE_NOTE.offline)).toBeNull();
    online(true);
    expect(screen.queryByText(STAGE_NOTE.offline_untold)).toBeNull();
  });

  it('opens in a new tab when it must not be framed, by a link that goes after one use', async () => {
    launches(cmi5Answer('OwnWindow'));
    show(packageCourse('cmi5'));
    await start();
    expect(frame()).toBeNull();
    const link = screen.getByRole('link', { name: 'Open the course (opens in a new tab)' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    await pass();
    expect(screen.queryByRole('link', { name: /new tab/ })).toBeNull();

    act(() => void window.dispatchEvent(new Event('focus')));
    await pass(500);
    expect(percent()).toBe('40');
    await start('Open it again');
    expect(launch).toHaveBeenCalledTimes(2);
  });
});

it('plays a content package with its menu, says when it counts and never that it saves', async () => {
  const { course } = packageCourse('scorm');
  const completion = { rule: 'on_open' as const };
  const menu = [
    { title: 'Start here', level: 1, href: 'index.html' },
    { title: 'Alarms', level: 1, href: 'alarms.html' },
  ];
  launches(contentAnswer(menu));
  show(packageCourse('scorm', { course: { ...course, completion } }));
  expect(screen.getByText(DONE_ON_OPEN)).toBeTruthy();
  await start();
  expect(frame()?.getAttribute('src')).toBe(`${CONTENT_ORIGIN}/s/launch/f/index.html`);
  fireEvent.click(button('Alarms'));
  expect(frame()?.getAttribute('src')).toBe(`${CONTENT_ORIGIN}/s/launch/f/alarms.html`);
  online(false);
  expect(screen.queryByText(STAGE_NOTE.offline_untold)).toBeNull();
});

it('waits with a page for a new tab, and closes without a frame', async () => {
  const menu = [
    { title: 'Handout', level: 1, href: 'handout.pdf', newTab: true as const },
    { title: 'Alarms', level: 1, href: 'alarms.html' },
  ];
  launches(contentAnswer(menu));
  show(packageCourse('scorm'));
  await start();
  expect(frame()).toBeNull();
  const open = screen.getByRole('link', { name: 'Open Handout' });
  expect(open.getAttribute('href')).toBe(`${CONTENT_ORIGIN}/s/launch/f/handout.pdf`);
  await pass(10_000);
  expect(screen.queryByText(STAGE_NOTE.slow)).toBeNull();
  fireEvent.click(button('Close the course'));
  await pass(CLOSING);
  expect(screen.getByText(COVER_NOTE.closed.text)).toBeTruthy();
});
