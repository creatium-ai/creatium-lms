import { z } from 'zod';

/** A lesson people attend, in a room or online. Only an item can be one. Its dates have routes of their own. */
export const SessionInput = z.strictObject({ kind: z.literal('session') });
export const SessionContent = z.object({ kind: z.literal('session') });
