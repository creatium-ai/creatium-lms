'use server';

import { AttachLibraryPackageBody, ModuleParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { callApi, type ApiFailure } from '../../../../_api/call';
import { fetchModules } from '../../../../_api/course-modules';
import { CourseModules } from '../../../../_api/course-shape';
import { coursePath } from '../_course/model';
import { COURSES_PATH } from '../_list/list-state';

export type AttachLibraryPackageAnswer =
  | { kind: 'attached'; modules: CourseModules }
  | { kind: 'invalid' }
  | { kind: 'refused'; failure: ApiFailure }
  | { kind: 'uncertain'; modules: CourseModules | null };

const MAY_FOLLOW_A_COMMIT: ReadonlySet<string> = new Set([
  'unreachable',
  'internal',
  'database_unavailable',
]);

/** The server might have committed before the connection, response, or readback failed. */
function mayHaveAttached({ code, status }: ApiFailure): boolean {
  const canBeAfterCommit = (status >= 200 && status < 300) || status >= 500;
  return MAY_FOLLOW_A_COMMIT.has(code) || (code === 'unexpected' && canBeAfterCommit);
}

/** Attaches one package to a stored module using the revision and publication state just reviewed. */
export async function attachLibraryPackageAction(
  target: unknown,
  selection: unknown,
): Promise<AttachLibraryPackageAnswer> {
  const params = ModuleParams.safeParse(target);
  const body = AttachLibraryPackageBody.safeParse(selection);
  if (!params.success || !body.success) {
    return { kind: 'invalid' };
  }
  const { courseId, moduleId } = params.data;
  const path = `/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/library-package`;
  const answer = await callApi({ method: 'POST', path, body: body.data, shape: CourseModules });
  if (answer.ok) {
    revalidatePath(COURSES_PATH);
    revalidatePath(coursePath(courseId));
    return { kind: 'attached', modules: answer.data };
  }
  if (!mayHaveAttached(answer.failure)) {
    return { kind: 'refused', failure: answer.failure };
  }
  // Read the current outline, but never infer that this particular request succeeded or send it again.
  const current = await fetchModules(courseId);
  return { kind: 'uncertain', modules: current.ok ? current.data : null };
}
