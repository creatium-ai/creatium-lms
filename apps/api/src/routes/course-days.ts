import { type MyCourse } from '@open-lms/contracts';
import { type MyCourse as MyCourseRow } from '@open-lms/db';

// The days of a person's own course that an answer leaves out where there is none.

export const toPathDay = ({ pathDueAt }: Pick<MyCourseRow, 'pathDueAt'>): { pathDueAt?: string } =>
  pathDueAt ? { pathDueAt: pathDueAt.toISOString() } : {};

/** The day it was completed is one of a mark by hand. Who marked it, and why, is not for them. */
export const toByHand = ({ completedByHand }: Pick<MyCourse, 'completedByHand'>) =>
  completedByHand ? { completedByHand } : {};
