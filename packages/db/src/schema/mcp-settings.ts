import { boolean, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

export const MCP_FIELDS = ['enabled', 'chatgpt', 'claude'] as const;
/** The same as `McpToolGroup` in the API's shapes. */
export const MCP_TOOL_GROUPS = ['learning', 'courses', 'people', 'progress'] as const;
export type McpToolGroupName = (typeof MCP_TOOL_GROUPS)[number];

export const mcpSettings = pgTable('mcp_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull(),
  chatgpt: boolean('chatgpt').notNull(),
  claude: boolean('claude').notNull(),
  /** What is off and not what is on, so a group that is new one day is on by itself. */
  groupsOff: text('groups_off', { enum: MCP_TOOL_GROUPS }).array().notNull().default([]),
  version: integer('version').notNull(),
});
