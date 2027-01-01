import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanColumns } from './clean.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** What a person brought from elsewhere, with the files they sent. */
export const PRIOR_LEARNING_TABLES: readonly GivenTable[] = [
  {
    table: schema.priorLearning,
    time: schema.priorLearning.createdAt,
    file: 'learning',
    as: 'learning_from_elsewhere',
    why: 'the certificates they added themselves, and what a reviewer said',
    gives: columns(
      'title issuer issued_on expires_on link state reason reviewed_at created_at updated_at',
    ),
    leaves: [...PLACE, ...columns('id reviewed_by revision')],
    whose: own,
    clean: cleanColumns('title', 'issuer', 'link', 'reason'),
  },
  {
    table: schema.priorLearningFiles,
    time: schema.priorLearningFiles.createdAt,
    file: 'learning',
    as: 'files_from_elsewhere',
    why: 'the files of those certificates, as base64',
    gives: columns('content_type bytes created_at'),
    leaves: [...PLACE, 'prior_learning_id'],
    reads: {
      title: sql`(select p.title from prior_learning p where p.id = prior_learning_id)`,
      bytes: sql`encode(bytes, 'base64')`,
    },
    whose: own,
    clean: cleanColumns('title'),
    large: 1,
  },
];
