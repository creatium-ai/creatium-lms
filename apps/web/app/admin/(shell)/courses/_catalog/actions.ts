'use server';

import { CatalogEdit, CourseParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { fetchCatalogSetting, saveCatalogSetting } from '../../../../_api/course-catalog';
import { coursePath } from '../_course/model';
import type { CatalogRead } from './use-catalog';

export async function readCatalogSetting(id: string): Promise<CatalogRead> {
  const course = CourseParams.safeParse({ courseId: id });
  if (!course.success) {
    return null;
  }
  const result = await fetchCatalogSetting(course.data.courseId);
  if (result.ok) {
    return result.data.enabled;
  }
  return result.kind === 'forbidden' || result.kind === 'not_found' ? 'refused' : null;
}

export async function changeCatalogSetting(id: string, input: unknown): Promise<boolean> {
  const course = CourseParams.safeParse({ courseId: id });
  const change = CatalogEdit.safeParse(input);
  if (!course.success || !change.success) {
    return false;
  }
  const result = await saveCatalogSetting(course.data.courseId, change.data);
  if (!result.ok || result.data.enabled !== change.data.enabled) {
    return false;
  }
  revalidatePath(coursePath(course.data.courseId), 'layout');
  return true;
}
