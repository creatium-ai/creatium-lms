import 'server-only';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ApiFailure } from '../../_api/call';
import type { Me } from '../../_api/me';
import { courseElsewhere } from '../../_lms/course-elsewhere';
import { courseRefused } from './refused';

/** A link to a course, or to an item in it, of another LMS of theirs opens that one first. */
export async function refusedOrElsewhere(
  failure: ApiFailure,
  me: Me,
  courseId: string,
  itemId?: string,
): Promise<ReactNode> {
  const elsewhere =
    failure.code === 'not_found' ? await courseElsewhere(me, courseId, itemId) : null;
  return elsewhere ? redirect(elsewhere) : courseRefused(failure);
}
