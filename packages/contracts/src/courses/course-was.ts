import { z } from 'zod';
import { LinkCompletionRule, storedAddress } from './content.js';

// Only compared with what is stored, so the limits of a text that is saved do not hold here.
const Text = z.string().trim();
const Address = Text.transform(storedAddress);

/** What a course opened, or null for nothing yet: one value, compared as a whole. */
const ContentWas = z
  .discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('link'), url: Address, completionRule: LinkCompletionRule }),
    z.strictObject({ kind: z.literal('lti'), toolId: z.guid().toLowerCase(), url: Address }),
    z.strictObject({
      kind: z.literal('video'),
      /** Left out for an uploaded file, as in a change. */
      url: Address.optional(),
      /** Which uploaded file it was. Left out, any file counts as the one that was seen. */
      videoId: z.guid().toLowerCase().optional(),
      durationSeconds: z.number().nullable().default(null),
      completionPercent: z.number(),
    }),
  ])
  .nullable();

/**
 * What the caller saw in a course before changing it, trimmed as a change is. A field sent with
 * it is refused (409) when someone else has changed that field since.
 */
export const CourseWas = z
  .strictObject({
    title: Text,
    description: Text.nullable(),
    objectives: z.array(Text).transform((lines) => lines.filter((line) => line !== '')),
    // Older stored names may differ only in their spaces.
    category: z.string().nullable(),
    content: ContentWas,
    /**
     * Which uploaded picture it had, or null for none. Compared when another picture is chosen: it
     * would delete an uploaded one for good.
     */
    coverVersion: z.guid().toLowerCase().nullable(),
  })
  .partial();
export type CourseWas = z.infer<typeof CourseWas>;
