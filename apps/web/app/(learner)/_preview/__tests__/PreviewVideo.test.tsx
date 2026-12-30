import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { AttemptProgress, ItemLaunchResponse } from '@open-lms/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attemptProgress, LAUNCH_ID, uploadedLaunch } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem, MyOutline } from '../../../_api/my-outline';
import { startVideoSession, type VideoSession } from '../../_player/video-session';
import { PreviewLesson } from '../PreviewLesson';
import { PreviewRoom } from '../room';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_player/takeover', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_player/takeover')),
  openTabChannel: () => null,
}));
vi.mock('../../_player/video-session', () => ({ startVideoSession: vi.fn() }));

const LENGTH = 720;
const VIDEO = {
  kind: 'video',
  durationSeconds: LENGTH,
  linkHost: null,
  completion: { rule: 'watched_share', percent: 90 },
  video: { uploaded: true, resumeAtSeconds: 0 },
  state: 'not_started',
  attempt: null,
};
const source = (): MyOutline =>
  changed(outline(), (item) =>
    item.id === ITEMS.pricing ? ({ ...item, ...VIDEO } as MyItem) : item,
  );
const opened = (): ItemLaunchResponse =>
  itemAnswer({
    ...(uploadedLaunch() as Partial<ItemLaunchResponse>),
    item: { id: ITEMS.pricing, title: 'Our pricing page' },
    attempt: attemptProgress({ progress: 0, completedAt: null }),
  });
/** New objects each time, as after the page was read again. */
const page = () => (
  <PreviewRoom>
    <PreviewLesson
      outline={source()}
      itemId={ITEMS.pricing}
      paths={{ signInPath: null, signOutPath: null }}
    />
  </PreviewRoom>
);

const dispose = vi.fn(async () => undefined);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', async (to: string) =>
    Response.json(to.endsWith('/outline') ? source() : opened()),
  );
  resetNavigation();
  Element.prototype.scrollIntoView = vi.fn();
  dispose.mockClear();
  vi.mocked(startVideoSession)
    .mockReset()
    .mockReturnValue({ dispose } as Partial<VideoSession> as VideoSession);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Other calls around the lesson would end the session, and the video would start again.
it('starts a video once, however often its page is drawn, also once the lesson is done', async () => {
  const { rerender } = renderInTheme(page());
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
  });
  await act(async () => rerender(page()));
  expect(startVideoSession).toHaveBeenCalledOnce();

  const { calls, show } = vi.mocked(startVideoSession).mock.calls[0]![2];
  await act(async () => {
    const report = { launchId: LAUNCH_ID, positionSeconds: LENGTH, watchedSeconds: LENGTH };
    const saved = await calls.sendProgress(ITEMS.pricing, report);
    const { data: server } = saved as { data: AttemptProgress };
    show({ server, retrying: false, waiting: false, stopped: null });
  });
  expect(screen.getByText('Lesson completed')).toBeTruthy();
  await act(async () => rerender(page()));

  expect(screen.getByText('Lesson completed')).toBeTruthy();
  expect(startVideoSession).toHaveBeenCalledOnce();
  expect(dispose).not.toHaveBeenCalled();
});
