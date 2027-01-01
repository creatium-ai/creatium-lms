import { sql } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { isOpen } from '../courses/items/opening.js';
import { isShown } from '../courses/items/shown.js';
import { type LtiField, type LtiRoster } from '../schema/lti-tools.js';
import { type Database } from '../sign-in.js';
import { rowsIn } from './launches.js';
import { LIVE_LINE_ITEMS } from './line-items.js';

/** What the tool's sign-in request is checked against, before anything is spent. */
export interface PendingLaunch {
  choice?: boolean;
  launchId: string;
  toolId: string;
  clientId: string;
  redirectUris: string[];
  subject: string;
  bindHash: string | null;
  /** Of the lesson or the course. Left out for a choice, which opens at the address of the tool. */
  opensAt?: string;
}

/** A launch that was started and not yet authenticated or expired, with its tool's addresses. */
export async function findPendingLtiLaunch(
  db: Database,
  launchId: string,
): Promise<PendingLaunch | undefined> {
  const [row] = await rowsIn<PendingLaunch>(
    db,
    sql`select l.id::text as "launchId", t.id::text as "toolId", t.client_id::text as "clientId",
          t.redirect_uris as "redirectUris", s.subject::text as "subject",
          l.bind_hash as "bindHash", l.target_link_uri as "opensAt"
        from lti_launches l
        join lti_tools t on t.id = l.tool_id and t.removed_at is null
        join lti_subjects s on s.tool_id = l.tool_id and s.user_id = l.user_id
        where l.id = ${launchId}
          and exists (select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and l.started_at is not null
          and l.authenticated_at is null and l.expires_at > now()`,
  );
  return row;
}

/** Everything the id_token is built from. Personal fields are read here and sent only if allowed. */
export interface AuthenticatedLaunch {
  launchId: string;
  organisationId: string;
  toolId: string;
  userId: string;
  attemptId: string;
  clientId: string;
  deploymentId: string;
  subject: string;
  targetLinkUri: string;
  custom: Record<string, string>;
  allowedFields: LtiField[];
  /** Whether the tool may read who is in the course. */
  roster: LtiRoster;
  courseId: string;
  courseTitle: string;
  /** Null when the whole course is the tool. */
  itemId: string | null;
  /** What was opened: the title of the lesson, or of the course. */
  resourceTitle: string;
  lineItemId: string;
  displayName: string | null;
  email: string;
  givenName: string | null;
  familyName: string | null;
}

/**
 * Spends the launch once, for the browser that started it, and only while the person is active,
 * still enrolled, the course is published, it or the lesson still launches this tool, and the
 * tool still has the address the id_token goes to. Otherwise nothing.
 */
export async function spendLtiAuth(
  db: Database,
  launchId: string,
  bindHash: string,
  redirectUri: string,
): Promise<AuthenticatedLaunch | undefined> {
  const [row] = await rowsIn<AuthenticatedLaunch>(
    db,
    sql`update lti_launches l set authenticated_at = now()
        from lti_tools t, lti_subjects s, users u, courses c, enrolments e, ${LIVE_LINE_ITEMS} li
        where l.id = ${launchId}
          and exists (select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and l.bind_hash = ${bindHash}
          and l.started_at is not null and l.authenticated_at is null and l.expires_at > now()
          and t.id = l.tool_id and t.removed_at is null and ${redirectUri} = any(t.redirect_uris)
          and s.tool_id = l.tool_id and s.user_id = l.user_id
          and u.id = l.user_id and u.status = 'active'
          and c.id = l.course_id and c.published
          and e.course_id = c.id and e.user_id = u.id and e.removed_at is null and ${stillOpen()}
          and li.tool_id = l.tool_id and li.course_id = c.id
          and li.item_id is not distinct from l.item_id
          and (l.item_id is null or exists (
            select 1 from course_items i where i.id = l.item_id and ${isShown()} and ${isOpen()}))
        returning l.id::text as "launchId", l.organisation_id::text as "organisationId",
          l.tool_id::text as "toolId", l.user_id::text as "userId",
          l.attempt_id::text as "attemptId",
          t.client_id::text as "clientId", t.deployment_id::text as "deploymentId",
          s.subject::text as "subject", l.target_link_uri as "targetLinkUri",
          t.custom || coalesce(case
            when li.lti_params::jsonb->>'toolId' = t.id::text
              and li.lti_params::jsonb->>'url' = l.target_link_uri
            then li.lti_params::jsonb->'custom' end, '{}'::jsonb) as "custom",
          t.allowed_fields as "allowedFields", t.roster as "roster", c.id::text as "courseId",
          c.title as "courseTitle", li.item_id::text as "itemId", li.label as "resourceTitle",
          li.id::text as "lineItemId",
          u.display_name as "displayName", u.email as "email",
          u.scim_name->>'givenName' as "givenName", u.scim_name->>'familyName' as "familyName"`,
  );
  return row;
}
