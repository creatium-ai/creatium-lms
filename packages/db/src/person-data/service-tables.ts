import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { toolName } from './names.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person connected and agreed to. */
export const SERVICE_TABLES: readonly GivenTable[] = [
  {
    table: schema.connectorConnections,
    time: schema.connectorConnections.connectedAt,
    file: 'services',
    as: 'connected_services',
    why: 'the services they connected, by name only',
    gives: columns('provider connected_at last_synced_at coaches_may_use'),
    leaves: [
      ...PLACE,
      ...columns(
        `id sealed_key sealed_with problem next_sync_at sync_claim ready_made_client_id
         app_missing_since`,
      ),
    ],
    whose: own,
  },
  {
    table: schema.ltiSubjects,
    time: schema.ltiSubjects.createdAt,
    file: 'services',
    as: 'outside_tools',
    why: 'the outside tools they opened, and the made-up id each tool knows them by',
    gives: columns('subject created_at'),
    leaves: [...PLACE, 'tool_id'],
    reads: { tool: toolName(sql`tool_id`) },
    whose: own,
  },
  {
    table: schema.consents,
    time: schema.consents.updatedAt,
    file: 'services',
    as: 'consents',
    why: 'what they agreed to',
    gives: columns('source granted updated_at'),
    leaves: PLACE,
    whose: own,
  },
  {
    table: schema.consentEvents,
    time: schema.consentEvents.recordedAt,
    file: 'services',
    as: 'consent_history',
    why: 'every answer they gave',
    gives: columns('source granted notice_version recorded_at'),
    leaves: [...PLACE, 'id', 'actor_id'],
    // Nobody is kept as having recorded what the person answered themselves.
    reads: {
      by: sql`case when coalesce(actor_id, user_id) = user_id then 'the person' else 'an admin' end`,
    },
    whose: own,
  },
];
