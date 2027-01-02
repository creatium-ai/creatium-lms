import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanTerm } from './clean.js';
import { courseTitle } from './names.js';
import { type GivenTable } from './types.js';

/** What a person suggested for the glossaries of their courses. */
export const GLOSSARY_TABLES: readonly GivenTable[] = [
  {
    table: schema.courseTerms,
    time: schema.courseTerms.createdAt,
    file: 'learning',
    as: 'suggested_terms',
    why: 'the terms they suggested for the glossary of a course',
    gives: columns('term meaning state created_at'),
    leaves: columns('id organisation_id course_id suggested_by'),
    reads: { course: courseTitle(sql`course_id`) },
    whose: ({ userId }) => sql`suggested_by = ${userId}`,
    clean: cleanTerm,
  },
];
