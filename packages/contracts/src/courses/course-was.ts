import { z } from 'zod';

// Only compared with what is stored, so the limits of a text that is saved do not hold here.
const Text = z.string().trim();

/**
 * What the caller saw in a course before changing it, trimmed as a change is. A field sent with
 * it is refused (409) when someone else has changed that field since.
 */
export const CourseWas = z
  .strictObject({
    title: Text,
    description: Text.nullable(),
    objectives: z.array(Text).transform((lines) => lines.filter((line) => line !== '')),
    category: Text.nullable(),
  })
  .partial();
export type CourseWas = z.infer<typeof CourseWas>;
