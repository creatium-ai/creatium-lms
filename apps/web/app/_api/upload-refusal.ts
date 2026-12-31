import { z } from 'zod';

/** A refusal from one of the web server's same-origin upload routes. */
export const UploadRefusal = z.object({
  error: z.object({
    code: z.string(),
    paths: z.array(z.string()).optional(),
    line: z.int().positive().optional(),
    column: z.int().positive().optional(),
    limit: z.int().positive().optional(),
    refused: z.int().positive().optional(),
  }),
});
