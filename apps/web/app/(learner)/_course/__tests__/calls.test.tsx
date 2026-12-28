import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptProgress, playback, uploadedLaunch } from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, done, inOrder, itemAnswer, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem, MyOutline } from '../../../_api/my-outline';
import { CallsFrom, LEARNER_CALLS, type LessonCalls } from '../calls';
import { ItemView } from '../ItemView';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});

vi.mock('../../_player/takeover', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_player/takeover')),
  openTabChannel: () => null,
}));

const PATHS = { signInPath: null, signOutPath: null };
const PICTURE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const ELSEWHERE = '/elsewhere';
const attempt = attemptProgress();
const saved = { ok: true, data: attempt } as const;

/** Calls that are none of a learner's: each address and each answer is from another place. */
const others = (): LessonCalls => ({
  readOutline: vi.fn(async () => ({ ok: true as const, data: outline() })),
  launchItem: vi.fn(async () => ({ ok: true as const, data: itemAnswer({ attempt }) })),
  readItemPage: vi.fn<LessonCalls['readItemPage']>(),
  confirmFinished: vi.fn(async () => saved),
  sendProgress: vi.fn(async () => saved),
  renewPlayback: vi.fn<LessonCalls['renewPlayback']>(),
  mediaAddress: () => `${ELSEWHERE}/video`,
  captionsAddress: (_playback, language) => `${ELSEWHERE}/captions/${language}`,
  stillAddress: (id) => `${ELSEWHERE}/still/${id}`,
  coverOf: () => `${ELSEWHERE}/cover`,
  pictureAddress: (at, id) => `${ELSEWHERE}/${at}/pictures/${id}`,
  openAddress: (at) => `${ELSEWHERE}/${at}/open`,
  coursePath: (id) => `${ELSEWHERE}/${id}`,
  itemPath: (id, itemId) => `${ELSEWHERE}/${id}/${itemId}`,
  home: { title: 'The other place', href: `${ELSEWHERE}/home` },
});

const show = (calls: LessonCalls, source: MyOutline, itemId: string) =>
  act(async () => {
    renderInTheme(
      <CallsFrom value={calls}>
        <ItemView outline={source} itemId={itemId} paths={PATHS} />
      </CallsFrom>,
    );
  });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const as = (itemId: string, over: Partial<MyItem>) =>
  changed(outline(), (item) => (item.id === itemId ? ({ ...item, ...over } as MyItem) : item));
const addresses = () =>
  [...document.querySelectorAll('[href], [src], [action]')].flatMap((element) =>
    ['href', 'src', 'action'].flatMap((name) => element.getAttribute(name) ?? []),
  );

const fetched = vi.fn();

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', fetched.mockReset().mockRejectedValue(new Error('nothing is asked')));
  resetNavigation('/');
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('lessons with calls that are not a learner’s own', () => {
  afterEach(() => {
    expect(fetched).not.toHaveBeenCalled();
    expect(addresses().filter((address) => !address.startsWith(ELSEWHERE))).toEqual([]);
  });

  it('opens and finishes a page on another site through them', async () => {
    const calls = others();
    await show(calls, as(ITEMS.pricing, { state: 'in_progress', attempt }), ITEMS.pricing);
    await press('I have finished');

    expect(calls.confirmFinished).toHaveBeenCalledExactlyOnceWith(attempt.attemptId);
    expect(addresses()).toContainEqual(expect.stringMatching(`${ITEMS.pricing}/open$`));
  });

  it('reads the words of a lesson through them, with their pictures', async () => {
    const calls = others();
    const attrs = { pictureId: PICTURE, alt: 'A map', decorative: false };
    const image = { type: 'image', attrs };
    const page = { type: 'doc', content: [image] };
    vi.mocked(calls.readItemPage).mockResolvedValue({ ok: true, data: { page } } as never);
    await show(calls, as(ITEMS.game, { hasPage: true }), ITEMS.game);

    expect(calls.readItemPage).toHaveBeenCalledOnce();
    expect(addresses()).toContainEqual(expect.stringMatching(`/pictures/${PICTURE}$`));
  });

  it('plays an uploaded video from them, with its captions', async () => {
    const calls = others();
    const answer = uploadedLaunch({ playback: playback({ captions: ['en'] }) });
    vi.mocked(calls.launchItem).mockResolvedValue({ ok: true, data: itemAnswer(answer) });
    const video = { uploaded: true, resumeAtSeconds: 0 };
    await show(calls, as(ITEMS.objections, { video }), ITEMS.objections);
    expect(addresses()).toContainEqual(expect.stringContaining('/still/'));
    await press('Play video');

    expect(addresses()).toEqual(
      expect.arrayContaining([`${ELSEWHERE}/video`, `${ELSEWHERE}/captions/en`]),
    );
    await act(async () => {
      const player = document.querySelector('video');
      player?.dispatchEvent(new Event('playing'));
      player?.dispatchEvent(new Event('pause'));
    });
    expect(calls.sendProgress).toHaveBeenCalled();
  });

  it('leads from a locked lesson to the one that opens', async () => {
    await show(others(), inOrder(), ITEMS.game);
    expect(screen.getByRole('link', { name: /^Go to / })).toBeTruthy();
  });

  it('goes back to their place from a course of one lesson that is done', async () => {
    const single = changed(only(ITEMS.pricing), done);
    await show(others(), { ...single, state: 'completed' }, ITEMS.pricing);
    expect(screen.getByRole('link', { name: 'Back to The other place' })).toBeTruthy();
  });
});

it('leaves a learner’s own lessons where they were', () => {
  const at = 'course/items/item';
  expect([
    LEARNER_CALLS.openAddress(at),
    LEARNER_CALLS.pictureAddress(at, 'one'),
    LEARNER_CALLS.stillAddress('course'),
    LEARNER_CALLS.itemPath('course', 'item'),
    LEARNER_CALLS.home.href,
  ]).toEqual([
    `/learner-api/me/courses/${at}/open`,
    `/learner-api/me/courses/${at}/pictures/one`,
    '/learner-api/media/courses/course/preview',
    '/courses/course/items/item',
    '/courses',
  ]);
});

/** A player that asks by itself would save something for an author who only looks. */
it('has no player that asks past them', () => {
  const names = Object.keys(LEARNER_CALLS).join('|');
  const direct = new RegExp(
    `import \\{[^}]*\\b(${names})\\b[^}]*\\} from '[^']*(learner-api|_ui/routes|cover)'|/learner-api/`,
  );
  const own = new Set(['calls.ts', 'use-course.ts', 'CourseView.tsx']);
  const asking = ['..', '../../_player'].flatMap((folder) =>
    readdirSync(join(__dirname, folder))
      .filter((name) => /\.tsx?$/.test(name) && !own.has(name))
      .filter((name) => direct.test(readFileSync(join(__dirname, folder, name), 'utf8'))),
  );
  expect(asking).toEqual([]);
});
