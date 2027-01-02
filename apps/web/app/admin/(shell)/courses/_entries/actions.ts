'use server';

import {
  ApproveEntryBody,
  CourseEntriesQuery,
  CourseEntryParams,
  CourseParams,
  type CourseEntries,
} from '@open-lms/contracts';
import {
  approveCourseEntry,
  fetchCourseEntries,
  removeCourseEntry,
} from '../../../../_api/course-entries';
import { failureOf, type Failure } from '../_actions/outcome';

/** `not_published`: a draft lets nothing in, as nobody would see it. */
export type EntryOutcome = { kind: 'saved' } | { kind: 'not_published' } | Failure;
/** No answer came. */
export interface Lost {
  kind: 'lost';
}

const INVALID: EntryOutcome = { kind: 'failed', requestId: null };

/** A page of what people added. Null when it could not be read. */
export async function readEntries(
  courseId: string,
  query: Partial<CourseEntriesQuery>,
): Promise<CourseEntries | null> {
  const params = CourseParams.safeParse({ courseId });
  const asked = CourseEntriesQuery.safeParse(query);
  if (!params.success || !asked.success) {
    return null;
  }
  const answer = await fetchCourseEntries(params.data.courseId, asked.data);
  return answer.ok ? answer.data : null;
}

/** `was`: when it was last changed, as the page shows it. */
export async function approveEntryAction(
  input: CourseEntryParams,
  was: string,
): Promise<EntryOutcome> {
  const params = CourseEntryParams.safeParse(input);
  const body = ApproveEntryBody.safeParse({ was });
  if (!params.success || !body.success) {
    return INVALID;
  }
  const answer = await approveCourseEntry(params.data, body.data);
  if (answer.ok) {
    return { kind: 'saved' };
  }
  return answer.kind === 'not_published' ? { kind: 'not_published' } : failureOf(answer);
}

export async function removeEntryAction(input: CourseEntryParams): Promise<EntryOutcome> {
  const params = CourseEntryParams.safeParse(input);
  if (!params.success) {
    return INVALID;
  }
  const answer = await removeCourseEntry(params.data);
  return answer.ok ? { kind: 'saved' } : failureOf(answer);
}
