import 'server-only';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ApiFailure } from '../../_api/call';
import type { Me } from '../../_api/me';
import { courseElsewhere } from '../../_lms/course-elsewhere';
import { enroll, joinWithCode } from '../courses/(list)/actions';
import { JoinFromLink } from './JoinFromLink';
import { loadOffer } from './load-offer';
import { courseRefused, PATHS } from './refused';

/**
 * A link to a course, or to an item in it, of another LMS of theirs opens that one first. A course
 * they can join offers that, as the Courses page does.
 */
export async function refusedOrElsewhere(
  failure: ApiFailure,
  me: Me,
  courseId: string,
  itemId?: string,
): Promise<ReactNode> {
  const offer = failure.code === 'not_enrolled' ? await loadOffer(me, courseId) : null;
  if (offer) {
    return <JoinFromLink {...offer} enroll={enroll} join={joinWithCode} paths={PATHS} />;
  }
  const elsewhere =
    failure.code === 'not_found' ? await courseElsewhere(me, courseId, itemId) : null;
  return elsewhere ? redirect(elsewhere) : courseRefused(failure);
}
