import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanBody } from './clean.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person wrote to others. An admin can't read it, so it is not in a file of theirs. */
export const MESSAGE_TABLES: readonly GivenTable[] = [
  {
    table: schema.messages,
    time: schema.messages.createdAt,
    file: 'person',
    as: 'messages',
    why: 'the messages they wrote to other people',
    gives: columns('body created_at deleted_at'),
    leaves: columns('id organisation_id conversation_id sender_id'),
    whose: ({ userId }) => sql`sender_id = ${userId}`,
    clean: cleanBody,
    onlyForOneself: true,
  },
  {
    table: schema.messageOptOuts,
    time: schema.messageOptOuts.createdAt,
    file: 'person',
    as: 'messages_off',
    why: 'since when they have messages turned off',
    gives: columns('created_at'),
    leaves: PLACE,
    whose: own,
  },
];
