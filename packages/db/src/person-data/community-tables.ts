import { sql } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanPost } from './clean.js';
import { courseTitle } from './names.js';
import { type GivenTable } from './types.js';

/**
 * What a person wrote for others to read, without what they deleted. While a report of it waits, its
 * text is in the report, which nobody but those who look at reports is told of: also not the writer.
 */
export const COMMUNITY_TABLES: readonly GivenTable[] = [
  {
    table: schema.communityPosts,
    time: schema.communityPosts.createdAt,
    file: 'person',
    as: 'community',
    why: 'the posts and replies they wrote in Community',
    gives: columns('title body created_at edited_at'),
    leaves: columns(
      `id organisation_id course_id parent_id author_id version deleted_at closed_at pinned_at
       last_activity_at`,
    ),
    reads: {
      kind: sql`case when parent_id is null then 'Post' else 'Reply' end`,
      course: courseTitle(sql`course_id`),
    },
    whose: ({ userId }) => sql`author_id = ${userId} and deleted_at is null`,
    clean: cleanPost,
  },
  {
    table: schema.communityReports,
    time: schema.communityReports.createdAt,
    file: 'person',
    as: 'community_reports',
    why: 'when they reported a post or a reply of somebody else',
    gives: columns('created_at'),
    leaves: columns(
      `id organisation_id post_id reporter_id kept_title kept_body kept_author_id kept_with_post`,
    ),
    whose: ({ userId }) => sql`reporter_id = ${userId}`,
  },
];
