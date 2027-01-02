'use server';

import { CourseParams } from '@open-lms/contracts';
import { startCourseWiki } from '../../../../_api/course-wiki';

/** `kind` is what `wrongText` has words for. */
export type StartResult =
  { kind: 'started'; pageId: string } | { kind: string; pageId?: undefined };

export async function startWikiAction(id: string): Promise<StartResult> {
  const course = CourseParams.safeParse({ courseId: id });
  if (!course.success) {
    return { kind: 'not_found' };
  }
  const result = await startCourseWiki(course.data.courseId);
  if (!result.ok) {
    return { kind: result.kind };
  }
  const { page } = result.data;
  return page ? { kind: 'started', pageId: page.id } : { kind: 'not_found' };
}
