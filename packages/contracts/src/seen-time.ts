import { z } from 'zod';

/** The time of the last change to something as the sender saw it, or `none` when it was not there. */
export const SeenTime = z.union([z.literal('none'), z.iso.datetime()]);
export type SeenTime = z.infer<typeof SeenTime>;
