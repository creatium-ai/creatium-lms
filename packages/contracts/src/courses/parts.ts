import { z } from 'zod';
import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES } from './modules.js';

const Revision = z.int().min(0);
const idsUpTo = (most: number) => z.array(z.guid().toLowerCase()).max(most).default([]);

/**
 * Modules and single lessons of another course, to copy into this one. Both revisions are those the
 * caller looked at: with another one, nothing is copied.
 */
export const AddCoursePartsBody = z
  .strictObject({
    fromCourseId: z.guid().toLowerCase(),
    fromRevision: Revision,
    /** Each goes after the last module, with all its lessons. */
    moduleIds: idsUpTo(MAX_COURSE_MODULES),
    /** Each goes at the end of the module in the address. */
    itemIds: idsUpTo(MAX_COURSE_ITEMS),
    revision: Revision,
    /** Whether learners get the copies at once, as the caller saw it. */
    wasPublished: z.boolean(),
  })
  .refine(({ moduleIds, itemIds }) => moduleIds.length + itemIds.length > 0, {
    path: ['moduleIds'],
    message: 'Choose a module or a lesson',
  });
export type AddCoursePartsBody = z.infer<typeof AddCoursePartsBody>;
