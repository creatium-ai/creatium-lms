import { z } from 'zod';

/** The uploaded package that an item plays now: the newest of those it was given. */
export const ItemPackage = z.object({
  id: z.guid(),
  /** What the package calls itself, which can differ from the name of the item. */
  title: z.string(),
  prerequisiteNote: z.string().optional(),
  /** It is over once it is finished, whatever its score. Left out when it has to be passed. */
  finishIsEnough: z.literal(true).optional(),
  /** Interactive content made with H5P. Left out for every other package. */
  format: z.literal('h5p').optional(),
  createdAt: z.iso.datetime(),
});
export type ItemPackage = z.infer<typeof ItemPackage>;

/**
 * Which package the sender was shown in the place an upload goes to, or `none` for a place without
 * one. The upload is refused (409, path `package`) when somebody else changed that since. Left out,
 * nothing is compared.
 */
export const PackageSeen = z.strictObject({
  seenPackage: z.union([z.literal('none'), z.guid().toLowerCase()]).optional(),
});
export type PackageSeen = z.infer<typeof PackageSeen>;
