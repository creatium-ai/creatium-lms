import 'server-only';
import type { Course, UpdateCourseBody } from '@open-lms/contracts';
import { fetchCourse, updateCourse } from '../../../../_api/courses';
import type { ApiFailure, ApiResult } from '../../../../_api/admin-call';
import type { FormValues } from '../_form/course-form';
import { linesOf } from '../_form/objectives';
import { seenFormOf, type SeenForm } from '../_form/seen-form';
import { failureOf, type Failure } from './outcome';

/** Someone else changed the same field. `now`: the course as it is, or null when it was not read. */
export interface ChangedMeanwhile {
  kind: 'conflict';
  now: SeenForm | null;
}

const DETAILS = ['title', 'description', 'objectives', 'category'] as const;

const isNothing = (body: UpdateCourseBody): boolean =>
  Object.values(body).every((value) => value === undefined);

/** Only the details that were changed on the form, each with what the form had opened with. */
function changesSince(
  body: UpdateCourseBody,
  values: FormValues,
  opened: FormValues,
): UpdateCourseBody {
  const { title, description, objectives, category, ...rest } = body;
  const details = { title, description, objectives, category };
  const was = { ...opened, objectives: linesOf(opened.objectives) };
  const changed = DETAILS.filter((field) => values[field] !== opened[field]);
  const only = (from: object) =>
    Object.fromEntries(Object.entries(from).filter(([field]) => changed.some((f) => f === field)));
  return { ...rest, ...only(details), ...(changed.length > 0 ? { was: only(was) } : {}) };
}

/**
 * Sends a change of a course. With what its form had opened with, a field nobody touched is left
 * out, so it undoes nothing that someone else changed meanwhile. Null: there was nothing to send.
 */
export async function sendChange(
  id: string,
  body: UpdateCourseBody,
  { values, was }: { values: FormValues; was?: FormValues },
): Promise<ApiResult<Course> | null> {
  const changes = was ? changesSince(body, values, was) : body;
  return isNothing(changes) ? null : updateCourse(id, changes);
}

/** A refusal that names fields is about someone else's change to them. */
export async function refusalOf(
  id: string,
  failure: ApiFailure,
): Promise<Failure | ChangedMeanwhile> {
  if (failure.kind !== 'conflict' || !failure.paths) {
    return failureOf(failure);
  }
  const now = await fetchCourse(id);
  if (!now.ok && now.kind === 'not_found') {
    return failureOf(now);
  }
  return { kind: 'conflict', now: now.ok ? seenFormOf(now.data) : null };
}
