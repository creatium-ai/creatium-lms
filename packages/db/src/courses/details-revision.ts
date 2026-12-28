import { createHash } from 'node:crypto';
import { type CourseRow } from './content-values.js';

type Details = Pick<CourseRow, 'title' | 'description' | 'objectives' | 'category'>;

/**
 * Stands for the details of a course as they are now, so a change can say which ones it was made
 * from. Taken from the texts, not from `updatedAt`, which a change to a lesson moves too.
 */
export const detailsRevision = ({ title, description, objectives, category }: Details): string =>
  createHash('sha256')
    .update(JSON.stringify([title, description, objectives, category]))
    .digest('hex')
    .slice(0, 16);
