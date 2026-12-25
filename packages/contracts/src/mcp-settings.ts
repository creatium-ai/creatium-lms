import { z } from 'zod';

/** Full preference snapshot. Installation settings are never client inputs. */
export const UpdateMcpSettings = z.strictObject({
  enabled: z.boolean(),
  chatgpt: z.boolean(),
  claude: z.boolean(),
  /** Lets assistants add drafts for the people who may manage courses. */
  write: z.boolean(),
  version: z.int().nonnegative(),
});
export type UpdateMcpSettings = z.infer<typeof UpdateMcpSettings>;

export const McpSettings = UpdateMcpSettings.extend({
  serverEnabled: z.boolean(),
  /** The installation lets assistants write; the organisation's own switch is `write`. */
  serverWrites: z.boolean(),
  url: z.url().nullable(),
});
export type McpSettings = z.infer<typeof McpSettings>;
