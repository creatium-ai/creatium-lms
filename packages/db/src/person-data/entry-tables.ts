import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanAnswers } from './clean.js';
import { itemTitle } from './names.js';
import { ofAttempt } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person wrote for others in their courses. */
export const ENTRY_TABLES: readonly GivenTable[] = [
  {
    table: schema.collectionEntries,
    time: schema.collectionEntries.createdAt,
    file: 'learning',
    as: 'collection_entries',
    why: 'what they added to the collections of their courses',
    gives: columns(
      'id attempt_id answers approved_at only_authors own_group created_at updated_at',
    ),
    leaves: ['organisation_id', 'own_group_set_id'],
    reads: {
      lesson: itemTitle(sql`(select coalesce(a.item_id, a.past_item_id) from attempts a
        where a.id = attempt_id)`),
    },
    whose: ofAttempt,
    clean: cleanAnswers,
    large: 10,
  },
];
