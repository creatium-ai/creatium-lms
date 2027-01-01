import { z } from 'zod';
import { JoinCodeEnd } from '../due-date.js';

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

export const CourseCatalog = z.strictObject({
  available: z.boolean(),
  /** Some course can be joined with a code. It may be one that is not listed. */
  hasCodes: z.literal(true).optional(),
  courses: z.array(
    z.strictObject({
      id: z.guid(),
      title: z.string(),
      category: z.string().nullable(),
      description: z.string().nullable(),
      coverPhoto: z.string().nullable(),
      coverVersion: z.guid().nullable(),
      needsCode: z.literal(true).optional(),
    }),
  ),
});
export type CourseCatalog = z.infer<typeof CourseCatalog>;
export const CatalogJoined = z.strictObject({ status: z.enum(['joined', 'already_enrolled']) });
export type CatalogJoined = z.infer<typeof CatalogJoined>;

/** `courseId`: only this course will do, for a code asked for on the course itself. */
export const JoinByCode = z.strictObject({
  code: z.string().min(1).max(64),
  courseId: z.guid().optional(),
});
export type JoinByCode = z.infer<typeof JoinByCode>;
export const JoinedByCode = CatalogJoined.extend({ courseId: z.guid() });
export type JoinedByCode = z.infer<typeof JoinedByCode>;
