import type { GiveCoursesCheckBody } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { CoursePick } from '../_actions/find-courses';
import { useDue } from '../_due/useDue';
import { counted, saved, START, type At } from './steps';

type Names = ReadonlyMap<string, string>;

/** Choosing the courses, counting what they come to, and saving exactly what was counted. */
export function useGive(people: Names) {
  const [at, setAt] = useState(START);
  const [courses, setCourses] = useState<ReadonlyMap<string, CoursePick>>(new Map());
  const [moves, setMoves] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const due = useDue();

  /** One at a time, however often a button is pressed. */
  const go = async (next: (at: At, choice: GiveCoursesCheckBody) => Promise<At>): Promise<void> => {
    const own = due.read();
    if (own === null) {
      // Its day can pass while the window is open: the field says what is wrong.
      setAt(START);
      return;
    }
    if (courses.size === 0 || running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    const choice = { userIds: [...people.keys()], courseIds: [...courses.keys()] };
    setAt(await next(at, own.kind === 'fixed' ? { ...choice, due: own } : choice));
    running.current = false;
    setBusy(false);
  };

  return {
    ...at,
    ...{ courses, setCourses, busy, due },
    /** Whether who has the one course already gets the new date too. */
    ...{ moves, setMoves },
    count: () => {
      setMoves(false);
      void go((now, choice) => counted(now, choice));
    },
    save: () => void go(saved),
    back: () => {
      setMoves(false);
      setAt(START);
    },
  };
}
export type Give = ReturnType<typeof useGive>;
