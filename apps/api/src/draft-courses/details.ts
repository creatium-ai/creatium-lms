import { detailsRevision, updateDraft } from '@open-lms/db';
import { actorOf } from '../people/answer.js';
import { changesOf } from '../routes/course-content.js';
import { refusedChange } from '../routes/courses.js';
import { type By, type ChangeOf } from './by.js';
import { REFUSALS } from './refusals.js';

/** Writes the details that were sent and answers their new revision. */
export async function changeDetails(
  { db, principal, requestId }: By,
  { params: { courseId }, body: { detailsRevision: read, ...changes } }: ChangeOf<'details'>,
) {
  const from = { id: courseId, detailsRevision: read };
  const result = await updateDraft(db, actorOf(principal, requestId), from, changesOf(changes));
  if (result.status === 'updated') {
    return { detailsRevision: detailsRevision(result.course) };
  }
  if (result.status === 'published') {
    throw REFUSALS.published();
  }
  throw result.status === 'changed' ? REFUSALS.detailsChanged() : refusedChange(result.status);
}
