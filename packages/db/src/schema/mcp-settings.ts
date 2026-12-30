import { boolean, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

export const MCP_FIELDS = ['enabled', 'chatgpt', 'claude', 'write'] as const;
/** The same as `McpToolGroup` in the API's shapes. */
export const MCP_TOOL_GROUPS = ['learning', 'courses', 'people', 'progress'] as const;
export type McpToolGroupName = (typeof MCP_TOOL_GROUPS)[number];
/**
 * Off in every organisation until an admin turns them on: they show an assistant other people's
 * data. A group added here later needs a migration that names it in the rows there are.
 */
export const MCP_GROUPS_OFF_AT_FIRST: readonly McpToolGroupName[] = ['people', 'progress'];

export const mcpSettings = pgTable('mcp_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull(),
  chatgpt: boolean('chatgpt').notNull(),
  claude: boolean('claude').notNull(),
  write: boolean('write').notNull().default(false),
  /** What is off and not what is on. */
  groupsOff: text('groups_off', { enum: MCP_TOOL_GROUPS })
    .array()
    .notNull()
    .default([...MCP_GROUPS_OFF_AT_FIRST]),
  version: integer('version').notNull(),
});
