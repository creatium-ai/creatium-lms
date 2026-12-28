import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CourseModules } from '../../../../../_api/course-shape';
import { anAddedPackage, COURSE_ID } from '../../../../../../test/courses';
import { anItem, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { readStored } from '../../_modules/read-stored';
import { lookAt } from '../look';
import { PACKAGE_COPY as C } from '../package-copy';
import { PackageScreen } from '../PackageScreen';
import { sendPackage, type SendEnd } from '../send';

// Someone else put another package in the course while this page was open.

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('../look', () => ({ lookAt: vi.fn() }));
vi.mock('../send', () => ({ sendPackage: vi.fn() }));
vi.mock('../../_modules/read-stored', () => ({ readStored: vi.fn() }));

const FIRST = '77777777-7777-4777-8777-777777777701';
const THEIRS = {
  id: '77777777-7777-4777-8777-777777777702',
  title: 'Height, second edition',
  createdAt: '2026-12-22T10:00:00.000Z',
};
const CHANGED: SendEnd = { ok: false, code: 'conflict', problems: ['package'] };
const ADDED: SendEnd = { ok: true, added: anAddedPackage() };
const FILE = new File(['x'], 'mine.zip', { type: 'application/zip' });

const W = C.replaced;
const lesson = { content: { kind: 'scorm' }, package: THEIRS } as const;
const onePart = (): CourseModules => {
  const item = { ...anItem(1, 'Data safety', lesson), id: COURSE_ID };
  return theModules({ modules: [{ id: COURSE_ID, title: null, items: [item] }] });
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { name });
/** Focus follows right after the words are there. */
const focused = async (name: string) => {
  const heading = await title(name);
  await waitFor(() => expect(heading).toBe(document.activeElement));
};
const sent = () => vi.mocked(sendPackage).mock.calls.map(([what]) => [what.file, what.seen]);

type Known = { shown?: string | null };
const screenOn = (known: Known) => {
  const course = { id: COURSE_ID, title: 'Data safety', published: false, has: 'scorm' } as const;
  return <PackageScreen course={{ ...course, ...known }} />;
};

function choose(known: Known = { shown: FIRST }, refreshedTo?: Known): HTMLInputElement {
  const { container, rerender } = renderInTheme(screenOn(known));
  if (refreshedTo) {
    rerender(screenOn(refreshedTo));
  }
  const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [FILE] } });
  return picker;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
  vi.mocked(sendPackage).mockResolvedValueOnce(CHANGED).mockResolvedValue(ADDED);
  vi.mocked(readStored).mockResolvedValue(onePart());
});
afterEach(cleanup);

it('says so, shows theirs, and replaces it with the chosen file only when asked to', async () => {
  choose();
  await focused(C.refused('mine.zip'));
  expect(screen.getByText(new RegExp(W.changed))).toBeTruthy();
  press(W.look);
  await focused(W.nowTitle);
  expect(screen.getByText(/“Height, second edition”, added on 22 Dec 2026/)).toBeTruthy();
  expect(sent()).toEqual([[FILE, FIRST]]);

  press(W.replace);
  await title(C.doneTitle);
  expect(sent()).toEqual([
    [FILE, FIRST],
    [FILE, THEIRS.id],
  ]);
});

it('tells again when a third one came in between', async () => {
  vi.mocked(sendPackage).mockReset().mockResolvedValue(CHANGED);
  choose();
  await title(C.refused('mine.zip'));
  press(W.look);
  await title(W.nowTitle);
  press(W.replace);
  await title(C.refused('mine.zip'));
  expect(screen.getByRole('button', { name: W.look })).toBeTruthy();
});

it('still compares with the first one when another file is chosen without looking', async () => {
  choose();
  await title(C.refused('mine.zip'));
  const other = new File(['y'], 'other.zip', { type: 'application/zip' });
  const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [other] } });
  await waitFor(() => expect(sent()).toHaveLength(2));
  expect(sent()[1]).toEqual([other, FIRST]);
});

it('sends what it showed: none, or nothing when it cannot be told', async () => {
  choose({ shown: null });
  await waitFor(() => expect(sent()).toEqual([[FILE, null]]));
  cleanup();
  vi.mocked(sendPackage).mockClear();
  choose({});
  await waitFor(() => expect(sent()).toEqual([[FILE, undefined]]));
});

it('can be asked to look once more when the course could not be read', async () => {
  vi.mocked(readStored).mockResolvedValueOnce(null);
  choose();
  await title(C.refused('mine.zip'));
  press(W.look);
  await screen.findByText(W.unread);
  press(W.look);
  await title(W.nowTitle);
});

it('offers nothing to replace in a course that has modules by now', async () => {
  vi.mocked(readStored).mockResolvedValue(theModules());
  choose();
  await title(C.refused('mine.zip'));
  press(W.look);
  await screen.findByText(W.goneCourse);
  expect(screen.queryByRole('button', { name: W.replace })).toBeNull();
  expect(screen.queryByRole('button', { name: W.look })).toBeNull();
});

it('forgets a look that is still on its way once another file is chosen', async () => {
  let answer: (course: CourseModules) => void = () => undefined;
  vi.mocked(readStored).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  vi.mocked(sendPackage).mockReset().mockResolvedValue(CHANGED);
  const picker = choose();
  await title(C.refused('mine.zip'));
  press(W.look);
  fireEvent.change(document.querySelector('input[type="file"]') ?? picker, {
    target: { files: [FILE] },
  });
  await waitFor(() => expect(sent()).toHaveLength(2));
  await act(async () => answer(onePart()));
  expect(screen.queryByRole('heading', { name: W.nowTitle })).toBeNull();
  expect(sent()[1]).toEqual([FILE, FIRST]);
});

it('names what the page showed on arrival, also when it is refreshed before a file is chosen', async () => {
  vi.mocked(sendPackage).mockReset().mockResolvedValue(ADDED);
  choose({ shown: FIRST }, { shown: THEIRS.id });
  await title(C.doneTitle);
  expect(sent()).toEqual([[FILE, FIRST]]);
});
