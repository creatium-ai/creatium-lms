import { z } from 'zod';

/** Full preference snapshot. Installation settings are never client inputs. */
export const UpdateMcpSettings = z.strictObject({
  enabled: z.boolean(),
  chatgpt: z.boolean(),
  claude: z.boolean(),
  version: z.int().nonnegative(),
});
export type UpdateMcpSettings = z.infer<typeof UpdateMcpSettings>;

export const McpSettings = UpdateMcpSettings.extend({
  serverEnabled: z.boolean(),
  url: z.url().nullable(),
});
export type McpSettings = z.infer<typeof McpSettings>;

/** The assistants a person can connect. */
export const McpProvider = z.enum(['claude', 'chatgpt']);
export type McpProvider = z.infer<typeof McpProvider>;

/** What anyone signed in may know to connect one: no preference or setting beyond that. */
export const McpConnection = z.object({
  enabled: z.boolean(),
  url: z.url().nullable(),
  providers: z.array(McpProvider),
  /** This person can change drafts through an assistant. Left out by an API that has no such tools. */
  writes: z.boolean().optional(),
});
export type McpConnection = z.infer<typeof McpConnection>;
