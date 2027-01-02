'use server';

import { ChangeCourseGrades, CourseParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { saveGradeSettings } from '../../../../_api/course-grades';
import { coursePath } from '../_course/model';
import type { SaveResult } from './policy';

export async function changeGrades(courseId: string, input: unknown): Promise<SaveResult> {
  const course = CourseParams.safeParse({ courseId });
  const change = ChangeCourseGrades.safeParse(input);
  if (!course.success || !change.success) {
    return { kind: 'failed' };
  }
  const result = await saveGradeSettings(course.data.courseId, change.data);
  if (!result.ok) {
    return { kind: result.kind === 'conflict' ? 'conflict' : 'failed' };
  }
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return { kind: 'saved', grading: result.data };
}
