import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CourseModules } from '../../../../../_api/course-shape';
import { anAddedPackage, COURSE_ID } from '../../../../../../test/courses';
import { anItem, itemId, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { lookAt } from '../../_package/look';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import { sendPackage, type SendEnd } from '../../_package/send';
import { itemAt } from '../changes';
import { draftOf, type DraftItem } from '../draft';
import { ReplaceDialog } from '../ReplaceDialog';
import type { PackageHost } from '../usePackageItem';

vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));

const aPackage = (place: number, title: string) => ({
  id: `77777777-7777-4777-8777-77777777770${place}`,
  title,
  createdAt: '2026-12-22T10:00:00.000Z',
});
const [FIRST, THEIRS] = [aPackage(1, 'First'), aPackage(2, 'Theirs')];
const courseWith = (now: typeof FIRST): CourseModules => {
  const item = anItem(2, 'Lab', { content: { kind: 'scorm' }, package: now });
  return theModules({ modules: [{ id: moduleId(1), title: 'One', items: [item] }] });
};
const CHANGED: SendEnd = { ok: false, code: 'conflict', problems: ['package'] };
const ADDED: SendEnd = { ok: true, added: anAddedPackage() };
const FILE = new File(['x'], 'mine.zip', { type: 'application/zip' });
const W = P.replaced;

const read = vi.fn<PackageHost['read']>();
const took = vi.fn();

/** As the page does it: what the host takes is what the dialog is about from then on. */
function Page() {
  const [course, setCourse] = useState(courseWith(FIRST));
  const packages: PackageHost = {
    note: null,
    ready: async () => ({ ok: true, courseId: COURSE_ID, saved: null }),
    take: (stored) => {
      took(stored);
      setCourse(stored);
    },
    read,
    refresh: vi.fn(),
  };
  const item = itemAt(draftOf(course), itemId(2)) as DraftItem;
  const back = { current: null };
  const dialog = { item, packages, onReplaced: vi.fn(), onClose: vi.fn(), returnFocus: back };
  return <ReplaceDialog {...dialog} />;
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { name });
/** Focus follows right after the words are there. */
const focused = async (name: string) => {
  const heading = await title(name);
  await waitFor(() => expect(heading).toBe(document.activeElement));
};
const seen = () => vi.mocked(sendPackage).mock.calls.map(([what]) => what.seen);
function choose(): void {
  const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [FILE] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
  vi.mocked(sendPackage).mockResolvedValueOnce(CHANGED).mockResolvedValue(ADDED);
  read.mockResolvedValue(courseWith(THEIRS));
});
afterEach(cleanup);

it('shows what someone else put there, and replaces that one with the same file', async () => {
  renderInTheme(<Page />);
  choose();
  await focused(P.refused('mine.zip'));
  expect(took).not.toHaveBeenCalled();
  press(W.look);
  await title(W.nowTitle);
  expect(screen.getByText(/“Theirs”/)).toBeTruthy();
  expect(took).toHaveBeenCalledExactlyOnceWith(courseWith(THEIRS));
  press(W.replace);
  await title(P.doneTitle);
  expect(seen()).toEqual([FIRST.id, THEIRS.id]);
});

it('goes on comparing with the one it opened on, also when the page behind it is newer', async () => {
  vi.mocked(sendPackage)
    .mockReset()
    .mockImplementation(async ({ file }, onSent) => {
      onSent(file.size);
      return { ok: false, code: 'unreachable', problems: [] };
    });
  renderInTheme(<Page />);
  choose();
  await waitFor(() => expect(took).toHaveBeenCalled());
  await title(P.refused('mine.zip'));
  choose();
  await waitFor(() => expect(seen()).toEqual([FIRST.id, FIRST.id]));
});

it('says so when the lesson is gone, and leaves the page behind it alone', async () => {
  read.mockResolvedValue(theModules({ modules: [] }));
  renderInTheme(<Page />);
  choose();
  await title(P.refused('mine.zip'));
  press(W.look);
  await screen.findByText(W.goneLesson);
  expect(took).not.toHaveBeenCalled();
});

it('names what it opened on, also when the course is read again before a file is chosen', async () => {
  vi.mocked(sendPackage).mockReset().mockResolvedValue(ADDED);
  const packages: PackageHost = {
    note: null,
    ready: async () => ({ ok: true, courseId: COURSE_ID, saved: null }),
    take: vi.fn(),
    read,
    refresh: vi.fn(),
  };
  const dialogOn = (now: typeof FIRST) => {
    const item = itemAt(draftOf(courseWith(now)), itemId(2)) as DraftItem;
    const about = { onReplaced: vi.fn(), onClose: vi.fn(), returnFocus: { current: null } };
    return <ReplaceDialog {...{ item, packages }} {...about} />;
  };
  const { rerender } = renderInTheme(dialogOn(FIRST));
  rerender(dialogOn(THEIRS));
  choose();
  await title(P.doneTitle);
  expect(seen()).toEqual([FIRST.id]);
});
