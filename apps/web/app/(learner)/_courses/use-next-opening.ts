import { useEffect, useState } from 'react';
import { readOutline } from '../_client/learner-api';
import { toCourse } from '../_learning/from-outline';
import { nextOpening } from '../_learning/model';
import type { CourseRow } from './course-row';

const mayWait = ({ hasLessons, state, href, access }: CourseRow): boolean =>
  hasLessons === true && state !== 'completed' && href !== null && !access?.ended;

/**
 * When the next lesson of a course opens, while everything left to do in it is still closed. The
 * list of courses does not say it, so it is read apart. Undefined also while nobody can say.
 */
export function useNextOpening(row: CourseRow): string | undefined {
  const { courseId } = row;
  const [known, setKnown] = useState<{ courseId: string; opensAt?: string } | null>(null);
  const asks = mayWait(row);
  useEffect(() => {
    if (!asks) {
      return undefined;
    }
    let isShown = true;
    const read = async (): Promise<void> => {
      const answer = await readOutline(courseId);
      if (isShown && answer.ok) {
        setKnown({ courseId, opensAt: nextOpening(toCourse(answer.data, null)) });
      }
    };
    void read();
    return () => {
      isShown = false;
    };
  }, [asks, courseId]);
  return asks && known?.courseId === courseId ? known.opensAt : undefined;
}
