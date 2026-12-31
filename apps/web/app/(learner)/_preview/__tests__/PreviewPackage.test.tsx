import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { ItemLaunchResponse, ScormPlayerMessage } from '@open-lms/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attemptProgress,
  cmi5Answer,
  CONTENT_ORIGIN,
  COURSE_ID,
  scormAnswer,
} from '../../../../test/learning';
import { resetNavigation } from '../../../../test/next-navigation';
import { changed, itemAnswer, ITEMS, outline } from '../../../../test/outline';
import { renderInTheme } from '../../../../test/render';
import type { MyItem } from '../../../_api/my-outline';
import { ItemView } from '../../_course/ItemView';
import { STAGE_NOTE } from '../../_course/package-copy';
import { PreviewLesson } from '../PreviewLesson';
import { PreviewRoom } from '../room';
import { AT_CREATIUM, NOTHING_SAVED, OTHER_SITE } from '../words';

vi.mock('next/navigation', async () => {
  const { navigation: one, navigationMock } = await import('../../../../test/next-navigation');
  return { ...navigationMock, useRouter: () => one };
});
vi.mock('../../_player/takeover', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('../../_player/takeover')),
  openTabChannel: () => null,
}));

const PATHS = { signInPath: null, signOutPath: null };
const ASKED = `/learner-api/courses/${COURSE_ID}/preview`;
const START = 'Start the lesson';
// The lesson is read again a second after its package went, as for a learner.
const CLOSING = 5000;
const HOUR = 3_600_000;
const FINISHED =
  'You have finished in the lesson. This is a preview, so nothing is saved here. You can close it now.';
const CLOSED = 'The lesson is closed. This is a preview, so nothing was saved here.';
const OVER = 'This preview is over. Open the lesson again.';

/** Not started by anybody, and the lesson after it waits for it. */
const source = (over: Partial<MyItem> = {}) => {
  const course = changed(outline(), (item) => {
    const fresh = { ...item, state: 'not_started', attempt: null };
    if (item.id === ITEMS.game) {
      return { ...fresh, opensAfter: { id: ITEMS.pricing, title: 'Our pricing page' } } as MyItem;
    }
    const isIt = item.id === ITEMS.pricing;
    return { ...fresh, ...(isIt && { kind: 'scorm', linkHost: null, ...over }) } as MyItem;
  });
  // Only these two: a lesson waits for each one before it.
  const modules = course.modules.map((module) => ({
    ...module,
    items: module.items.filter(({ id }) => [ITEMS.pricing, ITEMS.game].includes(id)),
  }));
  return {
    ...{ ...course, state: 'not_started' as const, attempt: null },
    modules: modules.filter(({ items }) => items.length > 0),
    itemCounts: { total: 2, completed: 0 },
  };
};

const fetched = vi.fn<typeof fetch>();
const asked = () => fetched.mock.calls.map(([to, init]) => `${init?.method} ${String(to)}`);
const refusal = (code: string, status: number) =>
  Response.json({ error: { code, requestId: null } }, { status });
const opened = (mayRecord = false): ItemLaunchResponse =>
  itemAnswer({
    ...scormAnswer(mayRecord),
    item: { id: ITEMS.pricing, title: 'Our pricing page' },
    attempt: attemptProgress({ progress: 0, completedAt: null }),
  });

function answers(over: { open?: () => Response; outline?: () => Response; item?: object } = {}) {
  const course = source(over.item);
  fetched.mockImplementation(async (to) => {
    const address = String(to);
    if (address.endsWith('/open')) {
      return over.open?.() ?? Response.json(opened());
    }
    return address.endsWith('/outline')
      ? (over.outline?.() ?? Response.json(course))
      : Response.json({
          page: {
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Before you start' }] },
              { type: 'package' },
            ],
          },
        });
  });
  return course;
}

const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
async function show(course = answers()) {
  renderInTheme(
    <PreviewRoom>
      <PreviewLesson outline={course} itemId={ITEMS.pricing} paths={PATHS} />
    </PreviewRoom>,
  );
  await pass();
}
async function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
  await pass();
}
const frame = () => document.querySelector('iframe');

type Said = ScormPlayerMessage extends infer M
  ? M extends unknown
    ? Omit<M, 'source'>
    : M
  : never;
async function says(message: Said) {
  const data = { source: 'open-lms-scorm', ...message };
  const from = { origin: CONTENT_ORIGIN, source: frame()?.contentWindow };
  await act(async () => void window.dispatchEvent(new MessageEvent('message', { data, ...from })));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => new EventTarget());
  vi.stubGlobal('fetch', fetched.mockReset());
  resetNavigation();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  expect(asked().filter((call) => !call.includes(ASKED))).toEqual([]);
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a SCORM package in the preview', () => {
  it('plays at the address it was given, and speaks of nothing that is saved', async () => {
    await show();
    expect(screen.getByText(/^Learners are done when the lesson says so\./)).toBeTruthy();
    await press(START);
    expect(frame()?.getAttribute('src')).toBe(scormAnswer().scorm?.playerUrl);

    await says({ event: 'finished' });
    expect(screen.getByText(FINISHED)).toBeTruthy();
    await press('Close the lesson');
    await pass(CLOSING);

    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(asked().filter((call) => call.startsWith('POST'))).toEqual([
      `POST ${ASKED}/items/${ITEMS.pricing}/open`,
    ]);
  });

  it.each([
    { from: 'an upload', item: {}, note: NOTHING_SAVED, other: AT_CREATIUM },
    { from: 'Creatium', item: { atCreatium: true }, note: AT_CREATIUM, other: NOTHING_SAVED },
  ])('from $from: its note is there before, during and after it', async ({ item, note, other }) => {
    await show(answers({ item }));
    const says = () => [screen.queryAllByText(note).length, screen.queryAllByText(other).length];
    expect(says()).toEqual([1, 0]);
    await press(START);
    expect(says()).toEqual([1, 0]);
    await press('Close the lesson');
    await pass(CLOSING);
    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(says()).toEqual([1, 0]);
  });

  it.each([true, false])('gets the microphone as for a learner: %s', async (mayRecord) => {
    await show(answers({ open: () => Response.json(opened(mayRecord)) }));
    await press(START);
    expect(frame()?.getAttribute('allow')?.includes('microphone')).toBe(mayRecord);
  });

  it('counts as done once it is closed, so the next lesson opens', async () => {
    await show();
    expect(screen.queryByRole('link', { name: /^Next lesson/ })).toBeNull();
    await press(START);
    expect(screen.queryByText('Lesson completed')).toBeNull();
    await press('Close the lesson');
    await pass(CLOSING);

    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Next lesson/ })).toBeTruthy();
  });

  it('is closed without a word of lost work, also while the network is away', async () => {
    await show();
    await press(START);
    await says({ event: 'waiting' });
    await press('Close the lesson');
    expect(
      screen.getByText('This is a preview. Nothing you do in the lesson is saved here.'),
    ).toBeTruthy();
    await press('Close anyway');
    await pass(CLOSING);
    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/may not have been saved/);
  });

  it('still speaks of nothing that is saved once full screen was refused', async ({
    onTestFinished,
  }) => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'fullscreenEnabled');
    });
    await show();
    await press(START);
    await says({ event: 'ready' });
    frame()!.requestFullscreen = () => Promise.reject(new Error());
    await press('Full screen');
    await says({ event: 'finished' });

    const refused = STAGE_NOTE.fullscreen.replace('course', 'lesson');
    expect(screen.getByText(`${FINISHED} ${refused}`)).toBeTruthy();
  });

  it('says when the package keeps more than learners could save', async () => {
    await show();
    await press(START);
    await says({ event: 'stopped', reason: 'too_large' });
    expect(screen.getByText(/^The lesson holds more than this LMS can save\./)).toBeTruthy();
  });

  it('is over when its address does not work any more, and is not done by that', async () => {
    await show();
    await press(START);
    await says({ event: 'stopped', reason: 'not_allowed' });
    await pass();
    expect(screen.getByText(OVER)).toBeTruthy();
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(screen.getByRole('button', { name: START })).toBeTruthy();
  });

  it('is over after the two hours that the server gave it, whatever this clock says', async () => {
    const attempt = attemptProgress({ lastActivityAt: '2020-01-01T00:00:00.000Z' });
    const scorm = { ...scormAnswer().scorm!, expiresAt: '2020-01-01T02:00:00.000Z' };
    await show(answers({ open: () => Response.json({ ...opened(), attempt, scorm }) }));
    await press(START);
    await pass(HOUR);
    expect(frame()).not.toBeNull();
    await pass(HOUR + CLOSING);
    expect(screen.getByText(OVER)).toBeTruthy();
  });

  it('says that the course is gone when it was deleted meanwhile', async () => {
    await show(answers({ outline: () => refusal('not_found', 404) }));
    await press(START);
    await says({ event: 'stopped', reason: 'not_allowed' });
    await pass();
    expect(screen.getByText('This course does not exist')).toBeTruthy();
  });

  it('says what is missing on an LMS without an encryption key', async () => {
    await show(answers({ open: () => refusal('launch_unavailable', 409) }));
    await press(START);
    expect(
      screen.getByText(
        'Packages can’t be played in the preview until this LMS has an encryption key.',
      ),
    ).toBeTruthy();
  });

  it('shows the words around it before it is started', async () => {
    await show(answers({ item: { hasPage: true } }));
    expect(screen.getByText('Before you start')).toBeTruthy();
    expect(screen.getByRole('button', { name: START })).toBeTruthy();
    expect(asked()).toEqual([`GET ${ASKED}/items/${ITEMS.pricing}/page`]);
  });
});

describe('a cmi5 package in the preview', () => {
  const answersWith = (launch: ReturnType<typeof cmi5Answer>, item: object = {}) =>
    answers({
      item: { kind: 'cmi5', ...item },
      open: () =>
        Response.json({ ...opened(), content: launch.content, scorm: null, cmi5: launch.cmi5 }),
    });

  it('plays in its frame, and is done once it is closed', async () => {
    const launch = cmi5Answer();
    await show(answersWith(launch));
    await press(START);
    expect(frame()?.getAttribute('src')).toBe(launch.cmi5?.launchUrl);
    await press('Close the lesson');
    await pass(CLOSING);
    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(screen.getByText('Lesson completed')).toBeTruthy();
  });

  it.each([
    { place: 'its own files', item: {}, note: NOTHING_SAVED, other: OTHER_SITE },
    { place: 'another site', item: { onOtherSite: true }, note: OTHER_SITE, other: NOTHING_SAVED },
  ])('with $place: its note is there before, during and after it', async (its) => {
    await show(answersWith(cmi5Answer(), its.item));
    const notes = () => [its.note, its.other].map((text) => screen.queryAllByText(text).length);
    expect(notes()).toEqual([1, 0]);
    await press(START);
    expect(notes()).toEqual([1, 0]);
    await press('Close the lesson');
    await pass(CLOSING);
    expect(notes()).toEqual([1, 0]);
  });

  it('is done once it is opened, where it needs a tab of its own', async () => {
    await show(answersWith(cmi5Answer('OwnWindow')));
    await press(START);
    expect(screen.getByText('This is a preview, so nothing is saved here.')).toBeTruthy();
    expect(screen.queryByText('Lesson completed')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /^Open the lesson/ }));
    await pass(CLOSING);
    expect(screen.getByText(/In this preview it is done once you opened it\.$/)).toBeTruthy();
    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Your progress here/);
  });

  it('drops an unopened cmi5 window link when the author returns after its expiry', async () => {
    const opening = { name: /^Open the lesson/ };
    const startsAt = Date.now();
    const next = vi
      .fn<() => string>()
      .mockReturnValueOnce(CONTENT_ORIGIN)
      .mockReturnValue('https://new-package.example.test');
    await show(
      answers({
        item: { kind: 'cmi5' },
        open: () => {
          const launch = cmi5Answer('OwnWindow', next());
          const lastActivityAt = new Date().toISOString();
          const expiresAt = new Date(Date.now() + 2 * HOUR).toISOString();
          return Response.json({
            ...opened(),
            content: launch.content,
            scorm: null,
            attempt: attemptProgress({ lastActivityAt }),
            cmi5: { ...launch.cmi5, expiresAt },
          });
        },
      }),
    );
    await press(START);
    expect(screen.getByRole('link', opening).getAttribute('href')).toContain(CONTENT_ORIGIN);
    vi.setSystemTime(startsAt + 2 * HOUR + 1);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(screen.queryByRole('link', opening)).toBeNull();
    expect(screen.getByText(OVER)).toBeTruthy();
    expect(screen.queryByText('Lesson completed')).toBeNull();
    expect(next).toHaveBeenCalledTimes(1);

    await press(START);
    const fresh = screen.getByRole('link', opening);
    expect(fresh.getAttribute('href')).toContain('https://new-package.example.test');
    fireEvent.click(fresh);
    await pass(CLOSING);
    expect(screen.getByText('Lesson completed')).toBeTruthy();
    expect(asked().filter((call) => call.startsWith('POST'))).toEqual(
      Array<string>(2).fill(`POST ${ASKED}/items/${ITEMS.pricing}/open`),
    );
  });
});

/** The author is signed in, and may do much more than a learner. */
it('holds a package to the same rules as for a learner', async () => {
  const rules = () =>
    Object.fromEntries(
      ['sandbox', 'allow', 'referrerpolicy'].map((name) => [name, frame()?.getAttribute(name)]),
    );
  await show();
  await press(START);
  const inPreview = rules();
  cleanup();

  const learners = source();
  fetched.mockImplementation(async (to) =>
    Response.json(String(to).endsWith('/launch') ? opened() : learners),
  );
  renderInTheme(<ItemView outline={learners} itemId={ITEMS.pricing} paths={PATHS} />);
  await press(START);
  expect(asked().at(-1)).toContain('/me/courses/');
  // The check after each test is about previews.
  fetched.mockClear();

  expect(inPreview).toEqual(rules());
  expect(inPreview.sandbox).toContain('allow-scripts');
  expect(inPreview.sandbox).not.toContain('top-navigation');
});
