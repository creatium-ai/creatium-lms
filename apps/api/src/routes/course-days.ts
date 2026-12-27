import { type MyCourse } from '@open-lms/contracts';
import { type MyCourse as MyCourseRow } from '@open-lms/db';

// The days of a person's own course that an answer leaves out where there is none.

export const toPathDay = ({ pathDueAt }: Pick<MyCourseRow, 'pathDueAt'>): { pathDueAt?: string } =>
  pathDueAt ? { pathDueAt: pathDueAt.toISOString() } : {};

type OwnMark = Pick<MyCourse, 'completedByHand' | 'completedDay'>;

/** What they hear of a mark by hand. Who marked it, and why, is not for them. */
export const toByHand = ({ completedByHand, completedDay }: OwnMark): OwnMark => ({
  ...(completedByHand ? { completedByHand } : {}),
  ...(completedDay ? { completedDay } : {}),
});

export const toAccessDay = ({
  endsAt,
  ended,
}: Pick<MyCourseRow, 'endsAt' | 'ended'>): { endsAt?: string; ended?: boolean } =>
  endsAt ? { endsAt: endsAt.toISOString(), ...(ended ? { ended } : {}) } : {};
