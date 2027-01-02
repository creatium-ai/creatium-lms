import { z } from 'zod';
import { JoinCodeEnd } from '../due-date.js';
import { PageQuery, pageOf } from './paging.js';

/** `until`: after this instant the code opens nothing. `listed`: people see the course without it. */
export const JoinCodeRule = z.strictObject({
  until: JoinCodeEnd.nullable(),
  listed: z.boolean(),
});
export type JoinCodeRule = z.infer<typeof JoinCodeRule>;

/** `enabled`: anyone may join. `code` is there while only people with the code may. */
export const CatalogSettings = z.strictObject({
  enabled: z.boolean(),
  code: JoinCodeRule.extend({ text: z.string() }).optional(),
});
export type CatalogSettings = z.infer<typeof CatalogSettings>;

/** `was` and `codeWas`: what the change was made from, so a newer one is not written over. */
export const CatalogEdit = z
  .strictObject({
    enabled: z.boolean(),
    code: JoinCodeRule.optional(),
    was: z.boolean(),
    codeWas: JoinCodeRule.optional(),
  })
  .refine(({ enabled, code }) => !(enabled && code), {
    path: ['code'],
    message: 'Anyone can join, so there is no code',
  });
export type CatalogEdit = z.infer<typeof CatalogEdit>;

/** Asks for another code in place of `was`. */
export const JoinCodeRenewal = z.strictObject({ was: z.string().min(1).max(64) });
export type JoinCodeRenewal = z.infer<typeof JoinCodeRenewal>;

/**
 * `codes`: the caller can ask for a code. A web app from before codes does not say so. It gets only
 * the courses that it can enroll people in, in the shape it knows.
 * `courseId`: only this course, for a person who followed its link.
 */
export const CatalogQuery = PageQuery.extend({
  codes: z.literal('true').optional(),
  courseId: z.guid().optional(),
});
export type CatalogQuery = z.infer<typeof CatalogQuery>;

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
    /** Left out of a course they can join now, and of one that asks for its code. */
    join: OfferState.optional(),
    /** Only who has its code may join, or ask to. */
    needsCode: z.literal(true).optional(),
  }),
).extend({
  /**
   * Some course can be joined with a code. It may be one that is not listed. Asked for one course:
   * that course can, and it is not in `items` when it is not listed.
   */
  hasCodes: z.literal(true).optional(),
});
export type CourseCatalog = z.infer<typeof CourseCatalog>;
export const CatalogJoined = z.strictObject({
  status: z.enum(['joined', 'already_enrolled', 'requested', 'waitlisted']),
});
export type CatalogJoined = z.infer<typeof CatalogJoined>;

/** After a request was taken back: `join` as in the list, or that they have the course by now. */
export const CatalogTakenBack = z.strictObject({
  status: z.enum(['taken_back', 'already_enrolled']),
  join: z.enum(['ask', 'waitlist']).optional(),
  /** Only its code opens the course again. */
  needsCode: z.literal(true).optional(),
});
export type CatalogTakenBack = z.infer<typeof CatalogTakenBack>;

/** `courseId`: only this course will do, for a code asked for on the course itself. */
export const JoinByCode = z.strictObject({
  code: z.string().min(1).max(64),
  courseId: z.guid().optional(),
});
export type JoinByCode = z.infer<typeof JoinByCode>;
export const JoinedByCode = CatalogJoined.extend({ courseId: z.guid() });
export type JoinedByCode = z.infer<typeof JoinedByCode>;
