import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { ofAttempt } from './learning-tables.js';
import { itemTitle } from './names.js';
import { type GivenTable } from './types.js';

/** What a person wrote for others in their courses. */
export const ENTRY_TABLES: readonly GivenTable[] = [
  {
    table: schema.collectionEntries,
    time: schema.collectionEntries.createdAt,
    file: 'learning',
    as: 'collection_entries',
    why: 'what they added to the collections of their courses',
    gives: columns('id attempt_id answers approved_at created_at updated_at'),
    leaves: ['organisation_id'],
    reads: {
      lesson: itemTitle(sql`(select coalesce(a.item_id, a.past_item_id) from attempts a
        where a.id = attempt_id)`),
    },
    whose: ofAttempt,
    large: 10,
  },
];
