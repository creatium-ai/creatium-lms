import { z } from 'zod';

/**
 * Which file a new LMS asks the old one for. Postgres throws at an id that is not a UUID and at
 * text with a NUL in it, so both are refused here.
 */
export const MoveFileQuery = z.discriminatedUnion('of', [
  z.strictObject({ of: z.enum(['video', 'file']), id: z.guid() }),
  z.strictObject({
    of: z.enum(['scorm', 'cmi5']),
    id: z.guid(),
    path: z
      .string()
      .min(1)
      .max(1024)
      .regex(/^[^\0]*$/),
  }),
]);
export type MoveFileQuery = z.infer<typeof MoveFileQuery>;
