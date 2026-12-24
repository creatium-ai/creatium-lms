import 'server-only';
import {
  PersonCourseList,
  PersonParams,
  type Permission,
  type PersonCourse,
} from '@open-lms/contracts';
import { callAdminApi } from '../../../../_api/admin-call';

/** One course on the person's page. */
export interface PersonCourseRow {
  id: string;
  title: string;
  state: 'not_started' | 'in_progress' | 'completed';
  /** From 0 to 1. */
  share: number;
}

export type PersonCoursesView =
  | { kind: 'given'; courses: PersonCourseRow[]; more: boolean }
  /** They could not be read just now. The rest of the person's page is still shown. */
  | { kind: 'problem' };

const READ_PROGRESS: Permission = 'progress.read';
const PAGE_SIZE = 50;

interface CoursesViewer {
  permissions: readonly Permission[];
  unitRoles?: readonly { permissions: readonly Permission[] }[];
}

const readsProgress = ({ permissions, unitRoles = [] }: CoursesViewer): boolean =>
  permissions.includes(READ_PROGRESS) ||
  unitRoles.some((held) => held.permissions.includes(READ_PROGRESS));

function toRow({ course: { id, title }, attempt, completedAt }: PersonCourse): PersonCourseRow {
  if (completedAt !== null) {
    return { id, title, state: 'completed', share: 1 };
  }
  return attempt === null
    ? { id, title, state: 'not_started', share: 0 }
    : { id, title, state: 'in_progress', share: attempt.progress };
}

/**
 * The courses a person has now, newest first. Null for a viewer who may not see how this person
 * is doing: nothing is said of courses then.
 */
export async function loadPersonCourses(
  viewer: CoursesViewer,
  rawId: unknown,
): Promise<PersonCoursesView | null> {
  const params = PersonParams.safeParse({ id: rawId });
  if (!readsProgress(viewer) || !params.success) {
    return null;
  }
  const answer = await callAdminApi({
    path: `/progress/people/${params.data.id}/courses?limit=${PAGE_SIZE}`,
    shape: PersonCourseList,
  });
  if (answer.ok) {
    const { items, nextCursor } = answer.data;
    const courses = items.filter(({ removedAt }) => removedAt === null).map(toRow);
    return { kind: 'given', courses, more: nextCursor !== null };
  }
  return answer.kind === 'not_found' || answer.kind === 'forbidden' ? null : { kind: 'problem' };
}
