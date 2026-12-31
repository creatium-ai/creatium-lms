import { useState } from 'react';
import type { MyCourseList } from '../../_api/my-course';
import { ACTIVE_COURSE } from './active-course';
import type { CourseRow } from './course-row';
import { reopenedIn, type Grouped } from './path-groups';
import { useSavedChoice } from './use-saved-choice';

type OpenRow = CourseRow & { href: string };
const canOpen = (row: CourseRow): row is OpenRow => row.href !== null && !row.access?.ended;

interface Listed extends Grouped {
  /** With nothing started, the one due soonest comes first, as on a home that opens on it. */
  bySoonest?: boolean;
  /** Those they enrolled in on this page: never active by themselves, only once picked. */
  joined?: readonly CourseRow[];
}

interface ActiveChoice extends Listed {
  picked: string | null;
}

const dueTime = ({ dueAt }: OpenRow): number =>
  dueAt === null ? Number.MAX_SAFE_INTEGER : Date.parse(dueAt);

/** Started ones first, then the newest, and last those finished before a lesson was added. */
function firstOf(rows: readonly OpenRow[], bySoonest: boolean): OpenRow | undefined {
  const unfinished = rows.filter(({ added }) => added === 0);
  const started = unfinished.find(({ state }) => state === 'in_progress');
  const waiting = bySoonest ? unfinished.sort((a, b) => dueTime(a) - dueTime(b)) : unfinished;
  return started ?? waiting[0] ?? rows[0];
}

/** The course picked, else the next one of the most urgent path, else the first of the others. */
function activeOf(choice: ActiveChoice): OpenRow | undefined {
  const { groups, singles, picked, bySoonest = false, joined = [] } = choice;
  const urgent = groups.filter((group) => !group.isDone);
  const inPaths = urgent.flatMap(({ steps }) => steps.flatMap(({ row }) => row ?? []));
  const others = [...singles, ...reopenedIn(groups)]
    .filter((row) => row.state !== 'completed')
    .filter(canOpen);
  const chosen = [...inPaths, ...others, ...joined]
    .filter(canOpen)
    .find((row) => row.courseId === picked);
  if (chosen === undefined && urgent[0] !== undefined) {
    // While its next course is not known, no later one takes the place.
    const next = urgent[0].steps[0]?.row;
    return next && canOpen(next) ? next : undefined;
  }
  return chosen ?? firstOf(others, bySoonest);
}

export interface ActiveCourse {
  row: CourseRow | undefined;
  /** The course picked on this page, or null before any was. */
  pickedHere: string | null;
  pick: (row: CourseRow) => void;
  /** The course picked last may not be kept in the account. */
  isUnsure: boolean;
  /** Keeps the same one while more of this list loads, also when one already started comes in. */
  hold: () => void;
}

/** The choice also stands in the address: it lasts a reload when the account does not keep it. */
function remember(courseId: string): void {
  const address = new URL(window.location.href);
  address.searchParams.set(ACTIVE_COURSE, courseId);
  window.history.replaceState(null, '', address);
}

export function useActiveCourse(
  first: MyCourseList,
  grouped: Listed,
  asked: string | null,
): ActiveCourse {
  const [pickedHere, setPickedHere] = useState<string | null>(null);
  const [held, setHeld] = useState<{ courseId: string; first: MyCourseList } | null>(null);
  const { save, isUnsure } = useSavedChoice(first.activeCourseId !== undefined);
  const kept = held?.first === first ? held.courseId : null;
  // One in the address keeps its place in the list when they enroll in it, as any other.
  const joined = grouped.joined?.filter(({ courseId }) => courseId === pickedHere);
  const row = activeOf({ ...grouped, joined, picked: pickedHere ?? kept ?? asked });
  return {
    row,
    pickedHere,
    pick: ({ courseId }) => {
      setPickedHere(courseId);
      remember(courseId);
      save(courseId);
    },
    isUnsure,
    hold: () => setHeld(row ? { courseId: row.courseId, first } : null),
  };
}
