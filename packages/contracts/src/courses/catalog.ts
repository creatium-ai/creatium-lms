import { z } from 'zod';
import { pageOf } from './paging.js';

export const CatalogSettings = z.strictObject({ enabled: z.boolean() });
export type CatalogSettings = z.infer<typeof CatalogSettings>;
export const CatalogEdit = CatalogSettings.extend({ was: z.boolean() });
export type CatalogEdit = z.infer<typeof CatalogEdit>;
/** The courses a person can join, by title. A list needs no more of a course than this. */
export const CourseCatalog = pageOf(
  z.strictObject({
    id: z.guid(),
    title: z.string(),
    category: z.string().nullable(),
    coverPhoto: z.string().nullable(),
    coverVersion: z.guid().nullable(),
  }),
);
export type CourseCatalog = z.infer<typeof CourseCatalog>;
export const CatalogJoined = z.strictObject({ status: z.enum(['joined', 'already_enrolled']) });
export type CatalogJoined = z.infer<typeof CatalogJoined>;
