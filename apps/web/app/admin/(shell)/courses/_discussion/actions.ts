'use server';

import { CommunitySettings, CourseDiscussionParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { changeCourseDiscussion } from '../../../../_api/community';
import { coursePath } from '../_course/model';

export type Saved = 'saved' | 'conflict' | 'failed';

export async function turnDiscussion(courseId: string, input: unknown): Promise<Saved> {
  const course = CourseDiscussionParams.safeParse({ courseId });
  const body = CommunitySettings.safeParse(input);
  if (!course.success || !body.success) {
    return 'failed';
  }
  const result = await changeCourseDiscussion(course.data.courseId, body.data);
  if (result.ok) {
    revalidatePath(coursePath(course.data.courseId));
    return 'saved';
  }
  return result.kind === 'conflict' ? 'conflict' : 'failed';
}
