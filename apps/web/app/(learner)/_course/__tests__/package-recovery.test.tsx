import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { MyCourse, ScormPlayerMessage } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  attemptProgress,
  cmi5Answer,
  CONTENT_ORIGIN,
  packageCourse,
  scormAnswer,
} from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { launch, readCourse } from '../../_client/learner-api';
import { CourseView } from '../CourseView';
import { CLOSE_QUESTION, STAGE_NOTE } from '../package-copy';

// A single VM worker may have loaded the player with a different API mock.
vi.hoisted(() => vi.resetModules());

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_client/learner-api', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_client/learner-api')),
  launch: vi.fn(),
  readCourse: vi.fn(),
}));

const PATHS = { signInPath: null, signOutPath: null };
const END = '2026-12-01T23:59:59.000Z';
const progress = () =>
  screen.getByRole('progressbar', { name: 'Your progress' }).getAttribute('aria-valuenow');
const frame = () => screen.getByTitle<HTMLIFrameElement>('Handling chemicals');
const read = (changes: Partial<MyCourse>) =>
  vi.mocked(readCourse).mockResolvedValue({ ok: true, data: packageCourse('scorm', changes) });

async function start(kind: 'scorm' | 'cmi5' = 'scorm') {
  const data = kind === 'scorm' ? scormAnswer() : cmi5Answer();
  vi.mocked(launch).mockResolvedValue({ ok: true, data });
  renderInTheme(<CourseView course={packageCourse(kind, { endsAt: END })} paths={PATHS} />);
  await act(async () => screen.getByRole('button', { name: 'Start the course' }).click());
  return frame();
}

function says(event: ScormPlayerMessage['event'], reason?: string) {
  const data = { source: 'open-lms-scorm', event, reason };
  const message = new MessageEvent('message', {
    source: frame().contentWindow,
    origin: CONTENT_ORIGIN,
    data,
  });
  act(() => void window.dispatchEvent(message));
}

const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close the course' }));
const returnToTab = () =>
  act(async () => {
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(500);
  });

const scrollIntoView = Element.prototype.scrollIntoView;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T22:00:00.000Z'));
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('BroadcastChannel', undefined);
  Element.prototype.scrollIntoView = vi.fn();
  resetNavigation();
  vi.mocked(launch).mockReset();
  vi.mocked(readCourse).mockReset();
  read({ state: 'in_progress', attempt: attemptProgress({ progress: 0.4 }) });
});
afterEach(() => {
  cleanup();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps the close warning when the package is ready again but a save still waits', async () => {
  await start();
  says('waiting');
  says('stopped', 'offline');
  says('ready');
  expect(screen.queryByText(STAGE_NOTE.offline)).toBeNull();
  close();
  expect(screen.getByRole('alertdialog').textContent).toContain(CLOSE_QUESTION.waiting);
});

it('updates the warning if work proves too large while the learner decides whether to close', async () => {
  await start();
  says('waiting');
  close();
  const question = screen.getByRole('alertdialog');
  expect(question.textContent).toContain(CLOSE_QUESTION.waiting);
  says('stopped', 'too_large');
  expect(question.textContent).toContain(CLOSE_QUESTION.too_large);
  expect(question.textContent).not.toContain(CLOSE_QUESTION.waiting);
});

it('keeps the server percentage when a session finishes without passing the course', async () => {
  await start();
  says('finished');
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText(STAGE_NOTE.finished)).toBeTruthy();
  expect(progress()).toBe('40');
  expect(screen.queryByText('Course completed')).toBeNull();
});

it('keeps the same package and last saved progress through a failed read on return', async () => {
  const content = await start();
  await returnToTab();
  expect(progress()).toBe('40');
  vi.mocked(readCourse).mockResolvedValueOnce({
    ok: false,
    failure: { code: 'offline', status: 0, requestId: null },
  });
  await returnToTab();
  expect(frame()).toBe(content);
  expect(progress()).toBe('40');
  read({ state: 'in_progress', attempt: attemptProgress({ progress: 0.7 }) });
  await returnToTab();
  expect(frame()).toBe(content);
  expect(progress()).toBe('70');
  expect(launch).toHaveBeenCalledTimes(1);
});

it('warns about pending work when a fresh course read shows that access ended', async () => {
  const content = await start();
  says('waiting');
  vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
  read({ available: false, ended: true, endsAt: END });
  await returnToTab();
  expect(content.isConnected).toBe(false);
  expect(screen.getByText('This course has closed for you')).toBeTruthy();
  expect(
    screen.getByText(
      /Your access ended on Dec 1\. Your latest work here may not have been saved\./,
    ),
  ).toBeTruthy();
  expect(screen.queryByText(/is saved/)).toBeNull();
});

it('ignores a SCORM finish message from a cmi5 lesson even in the active frame', async () => {
  const content = await start('cmi5');
  says('finished');
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByText(STAGE_NOTE.finished)).toBeNull();
  expect(progress()).toBe('0');
  expect(frame()).toBe(content);
});
