import { id } from './audit-roles.js';

/** `reason` is what the person who marked wrote: the only free text of a change that is kept. */
export type MarkedComplete = { courseId: string; day: string; reason: string };
export type MarkRemoved = { courseId: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 200;

export function markedComplete({ courseId, day, reason }: MarkedComplete): MarkedComplete {
  if (!DAY.test(day) || reason === '' || reason.length > MAX_REASON) {
    throw new Error('audit: a mark is recorded with its day and a short reason');
  }
  return { courseId: id(courseId), day, reason };
}

export const markRemoved = ({ courseId }: MarkRemoved): MarkRemoved => ({ courseId: id(courseId) });
