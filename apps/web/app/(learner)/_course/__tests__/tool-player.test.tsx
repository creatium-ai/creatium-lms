import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, ltiAnswer, packageCourse } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { launch, readCourse } from '../../_client/learner-api';
import { openTabChannel } from '../../_player/takeover';
import { CourseView } from '../CourseView';
import { inWordsOf } from '../words';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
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

const toolCourse = () => {
  const { course } = packageCourse('scorm');
  return packageCourse('scorm', { course: { ...course, kind: 'lti' } });
};
const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function start() {
  renderInTheme(
    <CourseView course={toolCourse()} paths={{ signInPath: null, signOutPath: null }} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Start the course' }));
  await pass();
}

beforeEach(() => {
  vi.useFakeTimers();
  resetNavigation('/courses/one');
  vi.mocked(openTabChannel).mockReturnValue(null);
  vi.mocked(launch).mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a lesson in an outside tool', () => {
  it('says only that it is not done, when the attempt moved on: maybe from another device', async () => {
    vi.mocked(launch).mockResolvedValue({ ok: true, data: ltiAnswer() });
    const attempt = attemptProgress({ lastActivityAt: '2026-12-02T09:00:00.000Z' });
    vi.mocked(readCourse).mockResolvedValue({ ok: true, data: { ...toolCourse(), attempt } });
    await start();
    fireEvent.submit(screen.getByRole('button', { name: /^Open the course/ }).closest('form')!);
    await pass();
    act(() => void window.dispatchEvent(new Event('focus')));
    await pass(500);
    expect(screen.getByText('This course is not done yet.')).toBeTruthy();
    expect(screen.queryByText(/has sent a result/)).toBeNull();
  });

  it('says that tools cannot be opened here, and whom to tell, not to try again', async () => {
    vi.mocked(launch).mockResolvedValue({
      ok: false,
      failure: { code: 'lti_unavailable', status: 503, requestId: null },
    });
    await start();
    const said =
      'This LMS cannot open a course of an outside tool at the moment. Tell the person who runs it.';
    expect(screen.getByText(said)).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
    // Of a lesson it says the same: only the singular is put into a lesson's words.
    expect(inWordsOf('item', said)).toContain('cannot open a lesson of an outside tool');
  });
});
