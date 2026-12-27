'use server';

import { ChangeCertificateSettings, CourseParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { saveCertificateSettings } from '../../../../_api/course-certificates';
import { coursePath } from '../_course/model';
import type { SaveResult } from './policy';

export async function changeCertificatePolicy(
  courseId: string,
  input: unknown,
): Promise<SaveResult> {
  const course = CourseParams.safeParse({ courseId });
  const change = ChangeCertificateSettings.safeParse(input);
  if (!course.success || !change.success) {
    return { kind: 'failed' };
  }
  const result = await saveCertificateSettings(course.data.courseId, change.data);
  if (!result.ok) {
    return { kind: result.kind === 'conflict' ? 'conflict' : 'failed' };
  }
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return { kind: 'saved', settings: result.data };
}
