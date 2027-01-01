'use server';

import {
  AnnouncementParams,
  CourseParams,
  CreateAnnouncementBody,
  EditAnnouncementBody,
  type CourseAnnouncement,
  type CourseAnnouncements,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import {
  addAnnouncement,
  changeAnnouncement,
  fetchAnnouncements,
  removeAnnouncement,
} from '../../../../_api/course-announcements';
import { coursePath } from '../_course/model';

/** `kind` is what `wrongText` has words for. */
export type SaveResult =
  { kind: 'saved'; announcement: CourseAnnouncement } | { kind: string; announcement?: undefined };

const INVALID = { kind: 'invalid' } as const;
const again = (courseId: string) => revalidatePath(coursePath(courseId), 'layout');

export async function moreAnnouncementsAction(
  courseId: string,
  cursor: string,
): Promise<CourseAnnouncements | null> {
  const course = CourseParams.safeParse({ courseId });
  if (!course.success || typeof cursor !== 'string') {
    return null;
  }
  const result = await fetchAnnouncements(course.data.courseId, cursor);
  return result.ok ? result.data : null;
}

function refusalOf({ kind, ...more }: { kind: string; paths?: string[] }): string {
  if (kind !== 'conflict') {
    return kind === 'not_found' ? 'gone' : kind;
  }
  if (more.paths?.includes('body.id')) {
    return 'differs';
  }
  return more.paths?.includes('body.notify') ? 'unpublished' : 'gone';
}

export async function addAnnouncementAction(id: string, input: unknown): Promise<SaveResult> {
  const course = CourseParams.safeParse({ courseId: id });
  const body = CreateAnnouncementBody.safeParse(input);
  if (!course.success || !body.success) {
    return INVALID;
  }
  const { courseId } = course.data;
  const result = await addAnnouncement(courseId, body.data);
  if (result.ok) {
    again(courseId);
    return { kind: 'saved', announcement: result.data };
  }
  const kind = refusalOf(result);
  if (kind === 'differs') {
    // The list behind the window then has the one that is there.
    again(courseId);
  }
  return { kind };
}

export async function editAnnouncementAction(
  place: { courseId: string; announcementId: string },
  input: unknown,
): Promise<SaveResult> {
  const params = AnnouncementParams.safeParse(place);
  const body = EditAnnouncementBody.safeParse(input);
  if (!params.success || !body.success) {
    return INVALID;
  }
  const { courseId, announcementId } = params.data;
  const result = await changeAnnouncement(courseId, announcementId, body.data);
  if (!result.ok) {
    return { kind: result.kind === 'not_found' ? 'gone' : result.kind };
  }
  again(courseId);
  return { kind: 'saved', announcement: result.data };
}

/** One that is gone already is what was asked for. */
export async function deleteAnnouncementAction(place: {
  courseId: string;
  announcementId: string;
}): Promise<string> {
  const params = AnnouncementParams.safeParse(place);
  if (!params.success) {
    return INVALID.kind;
  }
  const { courseId, announcementId } = params.data;
  const result = await removeAnnouncement(courseId, announcementId);
  if (!result.ok && result.kind !== 'not_found') {
    return result.kind;
  }
  again(courseId);
  return 'deleted';
}
