import { type MyCourse as MyCourseRow } from '@open-lms/db';

// The days of a person's own course that an answer leaves out where there is none.

export const toPathDay = ({ pathDueAt }: Pick<MyCourseRow, 'pathDueAt'>): { pathDueAt?: string } =>
  pathDueAt ? { pathDueAt: pathDueAt.toISOString() } : {};

export const toAccessDay = ({
  endsAt,
  ended,
}: Pick<MyCourseRow, 'endsAt' | 'ended'>): { endsAt?: string; ended?: boolean } =>
  endsAt ? { endsAt: endsAt.toISOString(), ...(ended ? { ended } : {}) } : {};
