import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { pathTitle } from './names.js';
import { own, PLACE } from './person-tables.js';
import { type GivenTable } from './types.js';

/** The learning paths given to a person, and since when. */
export const LEARNING_PATH_TABLES: readonly GivenTable[] = [
  {
    table: schema.learningPathAssignments,
    time: schema.learningPathAssignments.createdAt,
    file: 'learning',
    as: 'learning_path_assignments',
    why: 'the learning paths given to them alone',
    gives: columns('due_at due_days created_at'),
    // Empty for a path given to one person.
    leaves: [...PLACE, ...columns('id path_id kind group_id org_unit_id include_descendants')],
    reads: { path: pathTitle(sql`path_id`) },
    whose: own,
  },
  {
    table: schema.learningPathCoverage,
    time: schema.learningPathCoverage.since,
    file: 'learning',
    as: 'learning_path_coverage',
    why: 'since when each learning path is for them',
    gives: columns('since ended_at'),
    leaves: [...PLACE, 'assignment_id'],
    reads: {
      path: sql`(select ${pathTitle(sql`a.path_id`)} from learning_path_assignments a
        where a.id = assignment_id)`,
    },
    whose: own,
  },
  {
    table: schema.learningPathLearners,
    time: schema.learningPathLearners.assignedAt,
    file: 'learning',
    as: 'learning_paths',
    why: 'the learning paths they have or had',
    gives: columns('assigned_at due_at removed_at'),
    leaves: [...PLACE, 'id', 'path_id'],
    reads: { path: pathTitle(sql`path_id`) },
    whose: own,
  },
];
