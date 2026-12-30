import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ItemLaunchResponse } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attemptProgress,
  COURSE_ID,
  playback,
  uploadedLaunch,
  VIDEO_ID,
} from '../../../../test/learning';
import { navigation, resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, only, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem, MyOutline } from '../../../_api/my-outline';
import { Course } from '../../_themes/paper/Course';
import { PreviewCourse } from '../PreviewCourse';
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

const PATHS = { signInPath: null, signOutPath: null };
const PREVIEW = `/courses/${COURSE_ID}/preview`;
const ASKED = `/learner-api${PREVIEW}`;
const NOTE = /Preview\. Nothing is saved\./;
const FINISHED = 'I have finished';
const LINK = {
  kind: 'link',
  url: 'https://learn.example.org/',
  completionRule: 'on_confirm',
} as const;

const fresh = (source: MyOutline): MyOutline => ({
  ...changed(source, (item) => ({ ...item, state: 'not_started', attempt: null })),
  state: 'not_started',
  attempt: null,
});
const course = (over: Partial<MyItem> = {}) =>
  fresh(
    changed(outline(), (item) =>
      item.id === ITEMS.pricing ? ({ ...item, ...over } as MyItem) : item,
    ),
  );
/** The lesson waits for the one before it. */
const locked = () => course({ opensAfter: { id: ITEMS.objections, title: 'Price objections' } });

const fetched = vi.fn<typeof fetch>();
const asked = () => fetched.mock.calls.map(([to, init]) => `${init?.method} ${String(to)}`);
const addresses = () =>
  [...document.querySelectorAll('[src], [action]')].map(
    (element) => element.getAttribute('src') ?? element.getAttribute('action') ?? '',
  );
const answers = (source: MyOutline, opened: Partial<ItemLaunchResponse> = {}) =>
  fetched.mockImplementation(async (to) =>
    Response.json(
      String(to).endsWith('/outline')
        ? source
        : itemAnswer({
            item: { id: ITEMS.pricing, title: 'Our pricing page' },
            attempt: attemptProgress(),
            ...opened,
          }),
    ),
  );
const show = (source: MyOutline, itemId: string = ITEMS.pricing) =>
  act(async () => {
    renderInTheme(
      <PreviewRoom>
        <PreviewLesson outline={source} itemId={itemId} paths={PATHS} />
      </PreviewRoom>,
    );
  });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', fetched.mockReset());
  resetNavigation(`${PREVIEW}/items/${ITEMS.pricing}`);
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
});
afterEach(() => {
  // A learner's own addresses would start an attempt for an author who is enrolled too.
  expect(asked().filter((call) => !call.includes(ASKED))).toEqual([]);
  expect(addresses().filter((address) => address.includes('/me/'))).toEqual([]);
  cleanup();
  vi.unstubAllGlobals();
});

describe('a lesson in the preview', () => {
  it('says that nothing is saved, and leads back to the course', async () => {
    await show(course());
    expect(screen.getByText(NOTE).textContent).toContain('may still count your visit');
    expect(screen.queryByRole('link', { name: /^Skip/ })).toBeNull();
    const back = screen.getByRole('link', { name: 'Back to the course' });
    expect(back.getAttribute('href')).toBe(`/admin/courses/${COURSE_ID}`);
    const next = screen.getByRole('link', { name: /^Next lesson/ });
    expect(next.getAttribute('href')).toBe(`${PREVIEW}/items/${ITEMS.game}`);
  });

  it('reads a page and finishes it, with one question to the server', async () => {
    const page = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read these words' }] }],
    };
    const content = { kind: 'page', pageId: ITEMS.game, completionRule: 'on_confirm' };
    const source = course({ kind: 'page', completion: { rule: 'on_confirm' } } as Partial<MyItem>);
    answers(source, { content, page } as Partial<ItemLaunchResponse>);
    await show(source);
    expect(await screen.findByText('Read these words')).toBeTruthy();
    await press(FINISHED);
    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(asked()).toEqual([`POST ${ASKED}/items/${ITEMS.pricing}/open`]);
  });

  it('opens a page on another site in a tab, and hears of it here', async () => {
    const source = course();
    answers(source, { content: LINK });
    await show(source);
    const form = screen.getByRole('button', { name: /^Open the page/ }).closest('form')!;
    expect(form.getAttribute('action')).toBe(`${ASKED}/items/${ITEMS.pricing}/open-page`);
    await act(async () => {
      fireEvent.submit(form);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: FINISHED })).toBeTruthy(), {
      timeout: 3000,
    });
    await press(FINISHED);
    expect(screen.getByText('Lesson completed')).toBeTruthy();
  });

  const uploaded = () =>
    course({
      kind: 'video',
      durationSeconds: 720,
      linkHost: null,
      completion: { rule: 'watched_share', percent: 90 },
      video: { uploaded: true, resumeAtSeconds: 0 },
    } as Partial<MyItem>);
  const VIDEO = `${PREVIEW}/items/${ITEMS.pricing}/video`;
  /** The lesson opens with this file. */
  const opensWith = (videoId: string) => {
    const file = playback({ url: `${VIDEO}?file=${videoId}`, videoId, captions: ['en'] });
    answers(uploaded(), uploadedLaunch({ playback: file }) as Partial<ItemLaunchResponse>);
  };
  const CAPTIONS = `${ASKED}/items/${ITEMS.pricing}/captions/en`;

  it('plays an uploaded video, and keeps what is watched to itself', async () => {
    opensWith(VIDEO_ID);
    await show(uploaded());
    const still = `/learner-api${VIDEO}#`;
    expect(addresses()).toContainEqual(expect.stringContaining(still));
    await press('Play video');
    expect(addresses()).toEqual(
      expect.arrayContaining([`/learner-api${VIDEO}?file=${VIDEO_ID}`, CAPTIONS]),
    );
    await act(async () => {
      const player = document.querySelector('video');
      player?.dispatchEvent(new Event('playing'));
      player?.dispatchEvent(new Event('pause'));
    });
    expect(asked().filter((call) => call.startsWith('POST'))).toHaveLength(1);
  });

  // A file that was replaced is not found any more: the browser's player says only that it broke.
  it('opens the lesson again when its video is gone, and shows the new one', async () => {
    const another = '6f7a8b9c-0d1e-4f2a-8b3c-5d6e7f8a9b0c';
    opensWith(VIDEO_ID);
    await show(uploaded());
    await press('Play video');
    const player = document.querySelector('video')!;
    const before = document.querySelector('track');
    opensWith(another);
    await act(async () => {
      player.dispatchEvent(new Event('playing'));
      player.dispatchEvent(new Event('error'));
    });

    await waitFor(() =>
      expect(player.getAttribute('src')).toBe(`/learner-api${VIDEO}?file=${another}`),
    );
    expect(document.querySelector('track')).not.toBe(before);
    expect(document.querySelector('track')?.getAttribute('src')).toBe(CAPTIONS);
    const open = `POST ${ASKED}/items/${ITEMS.pricing}/open`;
    expect(asked().filter((call) => call.startsWith('POST'))).toEqual([open, open]);
  });

  it.each([
    ['coach', 'Learners talk to a coach here. The preview doesn’t start a session.'],
    ['roleplay', 'Learners practice in a roleplay here. The preview doesn’t start a session.'],
    ['lti', /^This lesson opens in another tool/],
    ['scorm', 'Packages can’t be played in the preview yet.'],
    ['cmi5', 'Packages can’t be played in the preview yet.'],
    ['file', 'Uploaded files can’t be opened in the preview yet.'],
    ['other', 'This lesson can’t be opened in the preview yet.'],
  ])('does not open a %s, and says why', async (kind, why) => {
    await show(course({ kind, linkHost: null, hasPage: kind === 'scorm' } as Partial<MyItem>));
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /start|open|play/i })).toBeNull();
    expect(asked()).toEqual([]);
  });
});

describe('a lesson before its turn', () => {
  it('can be reached from the one it waits for', async () => {
    await show(locked(), ITEMS.objections);
    const skip = screen.getByRole('link', { name: 'Skip to Our pricing page' });
    expect(skip.getAttribute('href')).toBe(`${PREVIEW}/items/${ITEMS.pricing}`);
  });

  it('waits as for a learner, and can be opened anyway', async () => {
    await show(locked());
    expect(screen.getByText('This lesson is not open yet')).toBeTruthy();
    await press('Open it anyway');
    expect(screen.queryByText('This lesson is not open yet')).toBeNull();
    const open = screen.getByRole('button', { name: /^Open the page/ });
    expect(document.activeElement?.contains(open)).toBe(true);
  });

  it('says why a package closed one for good, which can be opened anyway too', async () => {
    const condition = 'You already completed "Price objections"';
    const before = { id: ITEMS.objections, title: 'Price objections' };
    await show(course({ opensAfter: { ...before, condition, alternatives: [] } }));
    expect(screen.getByText('This lesson is closed')).toBeTruthy();
    expect(screen.getByText(`${condition}.`)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Go to/ })).toBeNull();
    await press('Open it anyway');
    expect(screen.queryByText('This lesson is closed')).toBeNull();
    expect(screen.getByRole('button', { name: /^Open the page/ })).toBeTruthy();
  });
});

describe('a course that changed while its preview was open', () => {
  const refuses = (code: string, status: number) =>
    fetched.mockImplementation(async () =>
      Response.json({ error: { code, requestId: null } }, { status }),
    );
  const page = () => course({ kind: 'page' } as Partial<MyItem>);

  it.each([
    ['not_found', 404],
    ['forbidden', 403],
  ])('says that the course is gone, and leads to the others (%s)', async (code, status) => {
    refuses(code, status);
    await show(page());
    expect(screen.getByRole('heading').textContent).toBe('This course does not exist');
    expect(document.body.textContent).not.toMatch(/saved/);
    const back = screen.getByRole('link', { name: 'Back to Courses' });
    expect(back.getAttribute('href')).toBe('/admin/courses');
  });

  it('says that a lesson was taken out, and leads to the course, which is still there', async () => {
    const source = page();
    fetched.mockImplementation(async (to) =>
      String(to).endsWith('/outline')
        ? Response.json(source)
        : Response.json({ error: { code: 'not_found', requestId: null } }, { status: 404 }),
    );
    await show(source);
    expect(screen.getByRole('heading').textContent).toBe('This lesson is not in the course');
    expect(document.body.textContent).not.toMatch(/saved/);
    const back = screen.getByRole('link', { name: 'Back to Sales onboarding' });
    expect(back.getAttribute('href')).toBe(PREVIEW);
  });

  it('offers another try when the lesson became one that does not open', async () => {
    refuses('conflict', 409);
    await show(page());
    expect(screen.getByText(/may have changed since you opened it/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

it('shows on the course’s own page what was done in a lesson of it', async () => {
  const source = course();
  answers(source, { content: LINK });
  const both = (isLesson: boolean) => (
    <PreviewRoom>
      {isLesson ? (
        <PreviewLesson outline={source} itemId={ITEMS.pricing} paths={PATHS} />
      ) : (
        <PreviewCourse outline={source} about="About selling" screen={Course} />
      )}
    </PreviewRoom>
  );
  const { rerender } = renderInTheme(both(false));
  expect(screen.getByText(NOTE)).toBeTruthy();
  const start = screen.getByRole('link', { name: /^Start/ });
  expect(start.getAttribute('href')).toBe(`${PREVIEW}/items/${ITEMS.welcome}`);
  expect(screen.queryByText(/1 of 4/)).toBeNull();
  rerender(both(true));
  await act(async () => {
    fireEvent.submit(screen.getByRole('button', { name: /^Open the page/ }).closest('form')!);
  });
  await waitFor(() => screen.getByRole('button', { name: FINISHED }), { timeout: 3000 });
  await press(FINISHED);
  rerender(both(false));
  expect(screen.getByText(/1 of 4/)).toBeTruthy();
});

it('goes back to the list of courses from a course of one lesson', async () => {
  await show(only(ITEMS.pricing, course()));
  expect(screen.getByRole('link', { name: 'Courses' }).getAttribute('href')).toBe('/admin/courses');
  expect(navigation.push).not.toHaveBeenCalled();
});
