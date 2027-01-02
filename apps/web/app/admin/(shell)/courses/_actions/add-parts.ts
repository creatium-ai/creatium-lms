'use server';

import { AddCoursePartsBody, ModuleParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { callApi, type ApiFailure } from '../../../../_api/call';
import { CourseModules } from '../../../../_api/course-shape';
import { coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';

export type AddPartsAnswer =
  | { kind: 'added'; modules: CourseModules }
  | { kind: 'refused'; failure: ApiFailure }
  /** No answer that says so either way: the copies may be there. */
  | { kind: 'uncertain' };

const INVALID: ApiFailure = { code: 'validation_failed', status: 400, requestId: null };

const isUncertain = ({ code, status }: ApiFailure): boolean =>
  code === 'unreachable' || code === 'unexpected' || status >= 500;

/** Copies modules and lessons of another course into a stored module's course, as both were seen. */
export async function addPartsAction(target: unknown, parts: unknown): Promise<AddPartsAnswer> {
  const params = ModuleParams.safeParse(target);
  const body = AddCoursePartsBody.safeParse(parts);
  if (!params.success || !body.success) {
    return { kind: 'refused', failure: INVALID };
  }
  const { courseId, moduleId } = params.data;
  const path = `/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/parts`;
  const answer = await callApi({ method: 'POST', path, body: body.data, shape: CourseModules });
  if (answer.ok) {
    revalidatePath(COURSES_PATH);
    revalidatePath(coursePath(courseId));
    return { kind: 'added', modules: answer.data };
  }
  return isUncertain(answer.failure)
    ? { kind: 'uncertain' }
    : { kind: 'refused', failure: answer.failure };
}
