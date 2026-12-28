import { cleanup, fireEvent, screen } from '@testing-library/react';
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
import { draftOf, type Draft, type DraftItem } from '../draft';
import { PackInPage } from '../PackInPage';
import { pageItem } from '../page-item';
import type { Editor } from '../useEditor';
import type { PackageHost } from '../usePackageItem';

vi.mock('../../_package/look', () => ({ lookAt: vi.fn() }));
vi.mock('../../_package/send', () => ({ sendPackage: vi.fn() }));

const PAGE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const aPackage = (place: number, title: string) => ({
  id: `77777777-7777-4777-8777-77777777770${place}`,
  title,
  createdAt: '2026-12-22T10:00:00.000Z',
});
const [MINE, THEIRS] = [aPackage(1, 'Mine'), aPackage(2, 'Theirs')];
type Played = typeof MINE | null | undefined;

const lesson = (played: Played) =>
  anItem(2, 'Lab', { content: { kind: played ? 'scorm' : 'page', pageId: PAGE }, package: played });
const courseOf = (...items: ReturnType<typeof anItem>[]): CourseModules =>
  theModules({ modules: [{ id: moduleId(1), title: 'One', items }] });
const CHANGED: SendEnd = { ok: false, code: 'conflict', problems: ['package'] };
const ADDED: SendEnd = { ok: true, added: anAddedPackage() };
const FILE = new File(['x'], 'mine.zip', { type: 'application/zip' });
const W = P.replaced;

const read = vi.fn<PackageHost['read']>();
const took = vi.fn();
/** What a save answers. Null: all of it was stored already. */
let saved: CourseModules | null = null;

/** The words were just kept, as before each upload, so the lesson is one that was written. */
const written = (was: DraftItem, hasPackage?: true): DraftItem =>
  pageItem(was.key, was, { title: was.title, pageId: PAGE, hasPackage });

function Page({ start }: { start: DraftItem }) {
  const [draft, setDraft] = useState<Draft>([
    { key: moduleId(1), id: moduleId(1), title: 'One', items: [start] },
  ]);
  const packages: PackageHost = {
    note: null,
    ready: async () => ({ ok: true, courseId: COURSE_ID, saved }),
    take: (stored) => {
      took(stored);
      setDraft(draftOf(stored));
    },
    read,
    refresh: vi.fn(),
  };
  const item = itemAt(draft, start.key) ?? itemAt(draft, itemId(2));
  const about = { onAdded: vi.fn(), onRefused: vi.fn(), onClose: vi.fn() };
  const editor = { writeOn: vi.fn() } as unknown as Editor;
  return item ? <PackInPage {...{ draft, item, editor, packages }} {...about} /> : null;
}

const open = (item: DraftItem) => renderInTheme(<Page start={item} />);
const stored = (played: Played): DraftItem => ({ key: itemId(2), ...lesson(played) });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { name });
const seen = () => vi.mocked(sendPackage).mock.calls.map(([what]) => what.seen);
function choose(): void {
  const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(picker, { target: { files: [FILE] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  saved = null;
  vi.mocked(lookAt).mockResolvedValue({ ok: true, kind: 'scorm' });
  vi.mocked(sendPackage).mockResolvedValue(ADDED);
});
afterEach(cleanup);

it.each([
  ['a page without a package says none', stored(null), undefined, null],
  ['a page with one names it', stored(MINE), true, MINE.id],
  ['a page that it was taken out of says none', stored(MINE), undefined, null],
  ['an older API that names none is not told any', stored(undefined), undefined, undefined],
] as const)('%s', async (_, was, hasPackage, expected) => {
  open(written(was, hasPackage));
  choose();
  await title(P.doneTitle);
  expect(seen()).toEqual([expected]);
});

it('a lesson that the save before it made says none, too', async () => {
  saved = courseOf(lesson(null));
  open(written({ ...stored(undefined), key: 'new-2', id: null }));
  choose();
  await title(P.doneTitle);
  expect(seen()).toEqual([null]);
});

it('shows the package that someone else put into the page, and replaces it on purpose', async () => {
  vi.mocked(sendPackage).mockResolvedValueOnce(CHANGED);
  // They put a lesson before it, too.
  read.mockResolvedValue(courseOf(anItem(1, 'Before'), lesson(THEIRS)));
  open(written(stored(null)));
  choose();
  await title(P.refused('mine.zip'));
  press(W.look);
  await title(W.nowTitle);
  expect(screen.getByText(/“Theirs”/)).toBeTruthy();
  // The open page has no place for theirs, so going on from it would take theirs out.
  expect(took).not.toHaveBeenCalled();
  press(W.replace);
  await title(P.doneTitle);
  expect(seen()).toEqual([null, THEIRS.id]);
});

it('names what it opened on, also when the course is read again behind it', async () => {
  const host = { note: null, take: vi.fn(), read, refresh: vi.fn() };
  const packages: PackageHost = {
    ...host,
    ready: async () => ({ ok: true, courseId: COURSE_ID, saved: null }),
  };
  const dialogOn = (played: Played) => {
    const item = written(stored(played), played ? true : undefined);
    const draft = [{ key: moduleId(1), id: moduleId(1), title: 'One', items: [item] }];
    const about = { onAdded: vi.fn(), onRefused: vi.fn(), onClose: vi.fn() };
    const editor = { writeOn: vi.fn() } as unknown as Editor;
    return <PackInPage {...{ draft, item, editor, packages }} {...about} />;
  };
  const { rerender } = renderInTheme(dialogOn(MINE));
  rerender(dialogOn(THEIRS));
  choose();
  await title(P.doneTitle);
  expect(seen()).toEqual([MINE.id]);
});
