import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** The posts of a company and of its courses. Notices name a post, so these go before them. */
export const COMMUNITY_TABLES: readonly MovedTable[] = [
  {
    table: schema.communitySettings,
    moves: columns('organisation_id enabled version'),
  },
  {
    table: schema.communityCourses,
    moves: columns('course_id organisation_id enabled version'),
  },
  {
    table: schema.communityPosts,
    moves: columns(
      `id organisation_id course_id parent_id author_id title body version created_at edited_at
       deleted_at closed_at pinned_at last_activity_at`,
    ),
    // A post before its replies: the database refuses a reply to a post it does not know.
    order: [
      { by: sql`(community_posts.parent_id is not null)`, type: 'boolean' },
      { by: sql`community_posts.id`, type: 'uuid' },
    ],
  },
  {
    table: schema.communityReports,
    moves: columns('id organisation_id post_id reporter_id created_at'),
  },
];
