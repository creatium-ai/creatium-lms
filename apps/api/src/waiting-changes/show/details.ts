import { type ShownChange } from '@open-lms/contracts';
import { type CourseRow, detailsRevision } from '@open-lms/db';
import { type ChangeOf } from '../../draft-courses/by.js';
import { type CourseNow } from '../../draft-courses/course-now.js';
import { REFUSALS } from '../../draft-courses/refusals.js';
import { changesOf } from '../../routes/course-content.js';
import { whatDiffers } from './facts.js';

/** The details an assistant can change, as they are kept. */
export const detailsOf = ({ title, description, objectives, category }: CourseRow) => ({
  title,
  description,
  objectives,
  category,
});

export function showDetails(
  { course }: CourseNow,
  { body: { detailsRevision: read, ...changes } }: ChangeOf<'details'>,
): ShownChange {
  if (detailsRevision(course) !== read) {
    throw REFUSALS.detailsChanged();
  }
  const before = detailsOf(course);
  return whatDiffers(before, { ...before, ...changesOf(changes) });
}
