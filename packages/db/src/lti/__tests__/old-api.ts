import { sql } from 'drizzle-orm';
import { type TestDb } from '../../__tests__/test-db.js';
import { rowsIn } from '../launches.js';

/**
 * The statements of the API from before a lesson could open a tool, word for word where it matters.
 * During an update that API runs beside the new one on the new tables. Do not change them with the
 * code: they are what is already installed.
 */
export interface OldLaunch {
  organisationId: string;
  toolId: string;
  userId: string;
  courseId: string;
  attemptId: string;
  startHash: string;
}

async function openLaunch(db: TestDb, launch: OldLaunch) {
  const { organisationId, toolId, userId, courseId, attemptId, startHash } = launch;
  await db.execute(sql`insert into lti_subjects (tool_id, user_id, organisation_id)
    values (${toolId}, ${userId}, ${organisationId}) on conflict (tool_id, user_id) do nothing`);
  await db.execute(sql`insert into lti_line_items (organisation_id, tool_id, course_id)
    values (${organisationId}, ${toolId}, ${courseId})
    on conflict (tool_id, course_id) do nothing`);
  const [lineItem] = await rowsIn<{ id: string }>(
    db,
    sql`select id::text as "id" from lti_line_items
        where tool_id = ${toolId} and course_id = ${courseId}`,
  );
  const [row] = await rowsIn<{ id: string }>(
    db,
    sql`insert into lti_launches
          (organisation_id, tool_id, user_id, course_id, attempt_id, start_hash, expires_at)
        values (${organisationId}, ${toolId}, ${userId}, ${courseId}, ${attemptId}, ${startHash},
          now() + interval '5 minutes')
        returning id::text as "id"`,
  );
  return { launchId: row.id, lineItemId: lineItem.id };
}

/** What it answers `/lti/start` from. Without an address it says that the launch has ended. */
const spendStart = (db: TestDb, launchId: string, startHash: string, bindHash: string) =>
  rowsIn<{ targetLinkUri: string | null }>(
    db,
    sql`update lti_launches l set started_at = now(), bind_hash = ${bindHash},
          target_link_uri = c.content_url
        from lti_subjects s, courses c
        where l.id = ${launchId}
          and exists (select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and l.start_hash = ${startHash}
          and l.started_at is null and l.expires_at > now()
          and s.tool_id = l.tool_id and s.user_id = l.user_id
          and c.id = l.course_id
        returning l.target_link_uri as "targetLinkUri"`,
  );

/** What it signs the person in to the tool from. Without a row it answers that the launch has ended. */
const spendAuth = (db: TestDb, launchId: string, bindHash: string, redirectUri: string) =>
  rowsIn<{ courseId: string; lineItemId: string }>(
    db,
    sql`update lti_launches l set authenticated_at = now()
        from lti_tools t, lti_subjects s, users u, courses c, enrolments e, lti_line_items li
        where l.id = ${launchId}
          and exists (select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and l.bind_hash = ${bindHash}
          and l.started_at is not null and l.authenticated_at is null and l.expires_at > now()
          and t.id = l.tool_id and t.removed_at is null and ${redirectUri} = any(t.redirect_uris)
          and s.tool_id = l.tool_id and s.user_id = l.user_id
          and u.id = l.user_id and u.status = 'active'
          and c.id = l.course_id and c.published and c.lti_tool_id = l.tool_id
          and e.course_id = c.id and e.user_id = u.id and e.removed_at is null
          and li.tool_id = l.tool_id and li.course_id = c.id
        returning c.id::text as "courseId", li.id::text as "lineItemId"`,
  );

/** The score columns it knows of a tool. A score for any other gets 404 and writes nothing. */
const lineItemsOf = (db: TestDb, organisationId: string, toolId: string) =>
  rowsIn<{ id: string; courseId: string }>(
    db,
    sql`select li.id::text as "id", li.course_id::text as "courseId" from lti_line_items li
        join courses c on c.id = li.course_id and c.lti_tool_id = li.tool_id
        where li.tool_id = ${toolId} and li.organisation_id = ${organisationId}
        order by li.created_at, li.id`,
  );

export const oldApi = { openLaunch, spendStart, spendAuth, lineItemsOf };
