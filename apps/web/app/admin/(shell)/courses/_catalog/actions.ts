'use server';

import {
  CatalogEdit,
  CourseParams,
  JoinCodeRenewal,
  type CatalogSettings,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import {
  fetchCatalogSetting,
  renewJoinCode,
  saveCatalogSetting,
} from '../../../../_api/course-catalog';
import { coursePath } from '../_course/model';
import type { CatalogRead } from './use-catalog';

const idOf = (courseId: string) => CourseParams.safeParse({ courseId }).data?.courseId;

export async function readCatalogSetting(id: string): Promise<CatalogRead> {
  const courseId = idOf(id);
  if (!courseId) {
    return null;
  }
  const result = await fetchCatalogSetting(courseId);
  if (result.ok) {
    return result.data;
  }
  return result.kind === 'forbidden' || result.kind === 'not_found' ? 'refused' : null;
}

export async function changeCatalogSetting(
  id: string,
  input: unknown,
): Promise<CatalogSettings | null> {
  const courseId = idOf(id);
  const change = CatalogEdit.safeParse(input);
  if (!courseId || !change.success) {
    return null;
  }
  const result = await saveCatalogSetting(courseId, change.data);
  if (!result.ok) {
    return null;
  }
  revalidatePath(coursePath(courseId), 'layout');
  return result.data;
}

/** Another code in place of `was`, which stops at once. */
export async function makeNewCode(id: string, was: string): Promise<CatalogSettings | null> {
  const courseId = idOf(id);
  const change = JoinCodeRenewal.safeParse({ was });
  if (!courseId || !change.success) {
    return null;
  }
  const result = await renewJoinCode(courseId, change.data);
  if (!result.ok) {
    return null;
  }
  revalidatePath(coursePath(courseId), 'layout');
  return result.data;
}
