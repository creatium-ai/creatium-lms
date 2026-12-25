import { boolean, integer, pgTable, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

export const MCP_FIELDS = ['enabled', 'chatgpt', 'claude', 'write'] as const;

export const mcpSettings = pgTable('mcp_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull(),
  chatgpt: boolean('chatgpt').notNull(),
  claude: boolean('claude').notNull(),
  write: boolean('write').notNull().default(false),
  version: integer('version').notNull(),
});
