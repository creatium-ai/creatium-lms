import 'server-only';
import { cache, type ReactNode } from 'react';
import type { ApiFailure } from '../../_api/call';
import { readPreviewOutline } from '../../_api/course-preview';
import { loadCourse } from '../../_api/courses';
import { COURSES_PATH } from '../../admin/(shell)/courses/_list/list-state';
import { PATHS } from '../_course/refused';
import { learnerFailure } from '../_guard/learner-page';
import { LearnerMessage } from '../_ui/LearnerMessage';
import { PREVIEW_WORDS } from './words';

/** The course of a page, read once for both the page and its browser-tab title. */
export const readPreviewOnce = cache((courseId: string) => readPreviewOutline({ courseId }));

/** What the course is about, which its list of lessons does not say. */
export async function aboutOf(courseId: string): Promise<string | null> {
  const course = await loadCourse(courseId);
  return course.ok ? course.data.description : null;
}

/** Why there is no preview. Whoever may not see one hears the same as for no course at all. */
export function previewRefused(failure: ApiFailure): ReactNode {
  if (failure.code === 'forbidden') {
    return <LearnerMessage kind="course_not_found" {...PATHS} />;
  }
  return failure.code === 'not_found' ? (
    <LearnerMessage
      kind="course_not_found"
      body={PREVIEW_WORDS.course_not_found}
      course={{ title: 'Courses', href: COURSES_PATH }}
      {...PATHS}
    />
  ) : (
    learnerFailure(failure)
  );
}

export const titleOf = (title: string): string => `Preview: ${title}`;
