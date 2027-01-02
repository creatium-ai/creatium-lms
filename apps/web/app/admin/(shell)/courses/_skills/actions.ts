'use server';

import { CourseParams, CourseSkillsEdit } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { saveCourseSkills } from '../../../../_api/course-skills';
import { coursePath } from '../_course/model';

export type SkillsSaved = { kind: 'saved'; skillIds: string[] } | { kind: 'conflict' | 'failed' };

export async function changeCourseSkills(id: string, input: unknown): Promise<SkillsSaved> {
  const course = CourseParams.safeParse({ courseId: id });
  const change = CourseSkillsEdit.safeParse(input);
  if (!course.success || !change.success) {
    return { kind: 'failed' };
  }
  const result = await saveCourseSkills(course.data.courseId, change.data);
  if (!result.ok) {
    return { kind: result.kind === 'conflict' ? 'conflict' : 'failed' };
  }
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return { kind: 'saved', skillIds: result.data.skillIds };
}
