import { z } from 'zod';
import { AI_PROVIDER_STATUSES, AiKeySeen, SavedAiKey } from './ai-provider.js';

/**
 * A Creatium API key as an admin pastes it. Only the start Creatium gives its keys is taken, so a
 * key of another service pasted here by mistake is never sent to Creatium.
 */
export const CreatiumKey = z
  .string()
  .trim()
  .max(1000)
  .regex(/^(?:sk|ck)_live_[\x21-\x7e]{8,}$/, {
    message: 'Paste the whole Creatium key. It starts with sk_live_ or ck_live_',
  });

export const CreatiumKeyBody = z.strictObject({ ...AiKeySeen.shape, key: CreatiumKey });
export type CreatiumKeyBody = z.infer<typeof CreatiumKeyBody>;

/** What to check. Without `key`, the saved one is checked. */
export const CreatiumCheckBody = z.strictObject({
  ...AiKeySeen.shape,
  key: CreatiumKey.optional(),
});
export type CreatiumCheckBody = z.infer<typeof CreatiumCheckBody>;

/** How the install stands and what is known of the saved key. Never the key. */
export const CreatiumSettings = z.object({
  status: z.enum(AI_PROVIDER_STATUSES),
  key: SavedAiKey.nullable(),
});
export type CreatiumSettings = z.infer<typeof CreatiumSettings>;

export const CREATIUM_CHECK_RESULTS = [
  'ok',
  /** Wrong, ended or removed, or the plan has no API access. */
  'key_refused',
  /** The key is real, but it or its account may not do this. */
  'no_access',
  'limit_reached',
  'unreachable',
] as const;
export const CreatiumCheckResult = z.object({ result: z.enum(CREATIUM_CHECK_RESULTS) });
export type CreatiumCheckResult = z.infer<typeof CreatiumCheckResult>;
