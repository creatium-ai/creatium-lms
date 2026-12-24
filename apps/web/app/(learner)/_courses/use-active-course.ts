import { useState } from 'react';
import type { MyCourseList } from '../../_api/my-course';
import { ACTIVE_COURSE } from './active-course';
import type { CourseRow } from './course-row';
import type { Grouped } from './path-groups';

type OpenRow = CourseRow & { href: string };
const canOpen = (row: CourseRow): row is OpenRow => row.href !== null;

interface ActiveChoice extends Grouped {
  picked: string | null;
}

/** The course picked, else the next one of the most urgent path, else one started, else the newest. */
function activeOf({ groups, singles, picked }: ActiveChoice): OpenRow | undefined {
  const urgent = groups.filter((group) => !group.isDone);
  const inPaths = urgent.flatMap(({ steps }) => steps.flatMap(({ row }) => row ?? []));
  const others = singles.filter((row) => row.state !== 'completed').filter(canOpen);
  const chosen = [...inPaths, ...others].filter(canOpen).find((row) => row.courseId === picked);
  if (chosen === undefined && urgent[0] !== undefined) {
    // While its next course is not known, no later one takes the place.
    const next = urgent[0].steps[0]?.row;
    return next && canOpen(next) ? next : undefined;
  }
  return chosen ?? others.find((row) => row.state === 'in_progress') ?? others[0];
}

export interface ActiveCourse {
  row: CourseRow | undefined;
  /** The course picked on this page, or null before any was. */
  pickedHere: string | null;
  pick: (row: CourseRow) => void;
  /** Keeps the same one while more of this list loads, also when one already started comes in. */
  hold: () => void;
}

/** The choice stands in the address, so it lasts a reload and the way back. */
function remember(courseId: string): void {
  const address = new URL(window.location.href);
  address.searchParams.set(ACTIVE_COURSE, courseId);
  window.history.replaceState(null, '', address);
}

export function useActiveCourse(
  first: MyCourseList,
  grouped: Grouped,
  asked: string | null,
): ActiveCourse {
  const [pickedHere, setPickedHere] = useState<string | null>(null);
  const [held, setHeld] = useState<{ courseId: string; first: MyCourseList } | null>(null);
  const kept = held?.first === first ? held.courseId : null;
  const row = activeOf({ ...grouped, picked: pickedHere ?? kept ?? asked });
  return {
    row,
    pickedHere,
    pick: ({ courseId }) => {
      setPickedHere(courseId);
      remember(courseId);
    },
    hold: () => setHeld(row ? { courseId: row.courseId, first } : null),
  };
}
