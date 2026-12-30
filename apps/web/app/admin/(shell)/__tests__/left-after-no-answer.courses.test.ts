import { vi } from 'vitest';
import { aCourse, aToolCourse } from '../../../../test/courses';
import { useAssign, type Choice } from '../courses/_assigned/useAssign';
import { useUnassign } from '../courses/_assigned/useUnassign';
import { useCopyCourse } from '../courses/_course/useCopyCourse';
import { useDeleteCourse } from '../courses/_course/useDeleteCourse';
import { usePublish } from '../courses/_course/usePublish';
import type { ChangeDueProps } from '../courses/_due/ChangeDue';
import { useChangeDue } from '../courses/_due/useChangeDue';
import { useDates, type DatesAsked } from '../courses/_learners/useDates';
import { useItemChanges } from '../courses/_library/change/useItemChanges';
import type { LibraryCard, LibraryView } from '../courses/_library/load';
import { useSaveMark, type SaveMarkProps } from '../courses/_mark/useSaveMark';
import { useChangeTool } from '../courses/_tool/useChangeTool';

const { answer, describeBackAfterNoAnswer, router, screenOf } = await vi.hoisted(
  () => import('../../../../test/left-after-no-answer'),
);
const COUNTS = vi.hoisted(() => ({ people: 3, alreadyEnrolled: 0, wouldEnrol: 3 }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => router,
}));
vi.mock('../courses/_actions/actions', () => ({
  assignCourseAction: answer,
  countAssignmentAction: () => Promise.resolve({ kind: 'counted', ...COUNTS }),
  publishCourseAction: answer,
  unassignCourseAction: answer,
  copyCourseAction: answer,
  deleteCourseAction: answer,
  changeToolAction: answer,
}));
vi.mock('../courses/_library/change/actions', () => ({ archiveItemAction: answer }));

const ROW = { id: 'r1', name: 'Sales', caption: 'Group', due: { kind: 'none' } } as const;
const GROUP = { kind: 'group', id: 'g1', name: 'Sales', memberCount: 3 } as const;
const CHOICE: Choice = { courseId: 'c1', audience: GROUP, includeBelow: true, picked: 'Sales' };
const ITEM = { id: 'i1', title: 'Our pricing page' } as LibraryCard;
const FORBIDDEN = { refused: { kind: 'forbidden' } };
const closing = { onSaved: vi.fn(), onClose: vi.fn() };
const DUE: ChangeDueProps = {
  ...{ name: 'Sales', due: { kind: 'none' }, ...closing },
  send: answer as ChangeDueProps['send'],
};
const DATES: DatesAsked = {
  ...{ due: { kind: 'none' }, endsAt: '2099-01-01T00:00:00.000Z', ...closing },
  send: answer as DatesAsked['send'],
};

const MARK: SaveMarkProps = {
  ...{ name: 'Grace Mbeki', now: null, onMarked: vi.fn() },
  send: answer as SaveMarkProps['send'],
};

describeBackAfterNoAnswer([
  screenOf(
    'publishing a course',
    () => usePublish('c1'),
    (now) => now.change(false),
    FORBIDDEN,
  ),
  screenOf(
    'a copy of a course',
    () => useCopyCourse(aCourse()),
    (now) => now.start(),
    FORBIDDEN,
  ),
  screenOf(
    'a course that is deleted',
    () => useDeleteCourse(aCourse(), vi.fn()),
    (now) => now.confirm(false),
    FORBIDDEN,
  ),
  screenOf(
    'the tool a course opens',
    () => useChangeTool(aToolCourse(), 0, () => undefined),
    (now) => now.submit(),
    { ...FORBIDDEN, first: (now) => now.link('https://tool.example.com/another') },
  ),
  screenOf(
    'archiving something in the library',
    () => useItemChanges({} as LibraryView, vi.fn()),
    (now) => now.archive(ITEM),
    FORBIDDEN,
  ),
  screenOf(
    'giving a course to a group',
    () => useAssign(vi.fn()),
    (now) => now.save(),
    { ...FORBIDDEN, first: (now) => now.choose(CHOICE) },
  ),
  screenOf(
    'taking a course from a group',
    () => useUnassign('c1', [ROW]),
    (now) => now.remove(),
    { ...FORBIDDEN, first: (now) => now.ask(ROW) },
  ),
  screenOf(
    'the due date of a group',
    () => useChangeDue(DUE),
    (now) => now.save(),
    FORBIDDEN,
  ),
  screenOf(
    'the dates of a learner',
    () => useDates(DATES),
    (now) => now.save(),
    { ...FORBIDDEN, first: (now) => now.change({ end: { on: false, date: '' } }) },
  ),
  screenOf(
    'a learner who is marked as complete',
    () => useSaveMark(MARK),
    (now) => now.save({ day: '2026-12-01', reason: 'On site' }),
    { refused: { kind: 'to_come' } },
  ),
]);
