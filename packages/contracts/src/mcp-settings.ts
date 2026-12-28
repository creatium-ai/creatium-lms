import { z } from 'zod';
import { McpGroupMoves, McpGroupSetting, McpGroupTools } from './mcp-tools.js';

const Preferences = z.object({
  enabled: z.boolean(),
  chatgpt: z.boolean(),
  claude: z.boolean(),
  /** Assistants may create and change drafts. Left out by an older API, and by an older page: it stays as it is. */
  write: z.boolean().optional(),
  version: z.int().nonnegative(),
});

/** Full preference snapshot. Installation settings are never client inputs. */
export const UpdateMcpSettings = z.strictObject({
  ...Preferences.shape,
  /** Only the groups to move, by the names the answer gives them. */
  groups: McpGroupMoves.optional(),
});
export type UpdateMcpSettings = z.infer<typeof UpdateMcpSettings>;

export const McpSettings = Preferences.extend({
  serverEnabled: z.boolean(),
  /** The installation lets assistants write; the organisation's own switch is `write`. */
  serverWrites: z.boolean().optional(),
  /** It also lets them change drafts that are there. Left out by an older API: it doesn't. */
  serverEdits: z.boolean().optional(),
  url: z.url().nullable(),
  /** Left out by an older API. */
  groups: z.array(McpGroupSetting).optional(),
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
  /** The tools this person is offered now. Left out by an older API. */
  groups: z.array(McpGroupTools).optional(),
});
export type McpConnection = z.infer<typeof McpConnection>;
