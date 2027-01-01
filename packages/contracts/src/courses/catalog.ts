import { z } from 'zod';
import { pageOf } from './paging.js';

export const CatalogSettings = z.strictObject({ enabled: z.boolean() });
export type CatalogSettings = z.infer<typeof CatalogSettings>;
export const CatalogEdit = CatalogSettings.extend({ was: z.boolean() });
export type CatalogEdit = z.infer<typeof CatalogEdit>;

/** `ask` and `waitlist`: what pressing the button does. The others: what the person did already. */
export const OfferState = z.enum(['ask', 'waitlist', 'requested', 'waitlisted']);
export type OfferState = z.infer<typeof OfferState>;

/** The courses a person can join, by title. A list needs no more of a course than this. */
export const CourseCatalog = pageOf(
  z.strictObject({
    id: z.guid(),
    title: z.string(),
    category: z.string().nullable(),
    coverPhoto: z.string().nullable(),
    coverVersion: z.guid().nullable(),
    /** Left out of a course anybody can join now. */
    join: OfferState.optional(),
  }),
);
export type CourseCatalog = z.infer<typeof CourseCatalog>;
export const CatalogJoined = z.strictObject({
  status: z.enum(['joined', 'already_enrolled', 'requested', 'waitlisted']),
});
export type CatalogJoined = z.infer<typeof CatalogJoined>;

/** After a request was taken back: `join` as in the list, or that they have the course by now. */
export const CatalogTakenBack = z.strictObject({
  status: z.enum(['taken_back', 'already_enrolled']),
  join: z.enum(['ask', 'waitlist']).optional(),
});
export type CatalogTakenBack = z.infer<typeof CatalogTakenBack>;
