import { and, eq, gt, isNull, isNotNull, sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { type Database } from '../sign-in.js';
import { type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { lockPeople, roleNames } from '../people/change.js';
import { ltiChoices as c, ltiTools as t } from '../schema.js';
import { rowsIn, subjectOf, LAUNCH_LIFETIME_SECONDS } from './launches.js';
import { type PendingLaunch, type AuthenticatedLaunch } from './launch-auth.js';
import { type LtiToolRow } from './tools.js';

const CHOOSING_SECONDS = 60 * 60;
const RESULT_SECONDS = 24 * 60 * 60;

type Choice = typeof c.$inferSelect;
type Owner = Pick<Choice, 'organisationId' | 'userId'>;
type Allowed = (roles: string[]) => boolean;
const live = (id: string) =>
  and(eq(c.id, id), gt(c.expiresAt, sql`clock_timestamp()`), openOrganisation(c.organisationId));
const registered = and(
  eq(t.id, c.toolId),
  eq(t.organisationId, c.organisationId),
  eq(t.deepLinkUrl, c.targetLinkUri),
  isNull(t.removedAt),
);

export function openChoice(
  db: Database,
  values: Owner & Pick<Choice, 'toolId' | 'startHash' | 'targetLinkUri'>,
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`delete from lti_choices where organisation_id=${values.organisationId} and expires_at < now()-interval '1 day'`,
    );
    await subjectOf(tx, values);
    const [row] = await tx
      .insert(c)
      .values({ ...values, expiresAt: sql`now()+make_interval(secs=>${LAUNCH_LIFETIME_SECONDS})` })
      .returning({ launchId: c.id });
    return row;
  });
}

export async function startChoice(db: Database, id: string, startHash: string, bindHash: string) {
  const [row] = await rowsIn<
    Pick<Choice, 'organisationId' | 'toolId' | 'targetLinkUri'> & {
      launchId: string;
      subject: string;
    }
  >(
    db,
    sql`
        update lti_choices l set bind_hash = ${bindHash}
        from lti_subjects s, lti_tools t
        where l.id = ${id} and l.start_hash = ${startHash} and l.bind_hash is null and l.expires_at > clock_timestamp()
          and exists(select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)
          and s.organisation_id = l.organisation_id and s.user_id = l.user_id and s.tool_id = l.tool_id
          and t.id = l.tool_id and t.organisation_id = l.organisation_id and t.deep_link_url = l.target_link_uri and t.removed_at is null
        returning l.id as "launchId", l.organisation_id as "organisationId", l.tool_id as "toolId",
        l.target_link_uri as "targetLinkUri", s.subject`,
  );
  return row;
}

export async function pendingChoice(db: Database, id: string): Promise<PendingLaunch | undefined> {
  const [row] = await rowsIn<PendingLaunch>(
    db,
    sql`select l.id as "launchId",l.bind_hash as "bindHash",
        t.id as "toolId", t.client_id as "clientId", t.redirect_uris as "redirectUris", s.subject
        from lti_choices l join lti_tools t on t.id = l.tool_id and t.organisation_id = l.organisation_id
        join lti_subjects s on s.tool_id = l.tool_id and s.user_id = l.user_id and s.organisation_id = l.organisation_id
        where l.id = ${id} and l.bind_hash is not null and l.authenticated_at is null and l.expires_at > now()
          and t.removed_at is null and t.deep_link_url = l.target_link_uri
          and exists(select 1 from organisations o where o.id = l.organisation_id and o.closed_at is null)`,
  );
  return row && { ...row, choice: true };
}

async function author(tx: Transaction, owner: Owner, allowed: Allowed) {
  const [person] = await lockPeople(tx, owner.organisationId, [owner.userId]);
  return person?.row.status === 'active' && allowed(roleNames(person));
}

export type ChoiceLaunch = Omit<
  AuthenticatedLaunch,
  'courseId' | 'courseTitle' | 'resourceTitle' | 'attemptId' | 'lineItemId' | 'itemId'
> & { data: string };
export function authenticateChoice(
  db: Database,
  id: string,
  bindHash: string,
  redirect: string,
  allowed: Allowed,
) {
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select()
      .from(c)
      .where(and(live(id), eq(c.bindHash, bindHash), isNull(c.authenticatedAt)));
    if (!owner || !(await author(tx, owner, allowed))) {
      return undefined;
    }
    const [row] = await rowsIn<ChoiceLaunch>(
      tx,
      sql`update lti_choices l set authenticated_at=now(),
        expires_at=clock_timestamp()+make_interval(secs=>${CHOOSING_SECONDS})
        from lti_tools t, users u, lti_subjects s
        where l.id = ${id} and l.organisation_id = ${owner.organisationId} and l.authenticated_at is null and l.expires_at > clock_timestamp()
          and t.id = l.tool_id and t.organisation_id = l.organisation_id and t.removed_at is null and t.deep_link_url = l.target_link_uri
          and ${redirect} = any(t.redirect_uris) and u.id = l.user_id and u.organisation_id = l.organisation_id
          and s.tool_id = l.tool_id and s.user_id = u.id and s.organisation_id = l.organisation_id
        returning l.id as "launchId", l.organisation_id as "organisationId", l.tool_id as "toolId", u.id as "userId",
        t.client_id as "clientId", t.deployment_id as "deploymentId", s.subject, l.data,
        l.target_link_uri as "targetLinkUri", t.custom, t.allowed_fields as "allowedFields",
        u.display_name as "displayName", u.email, u.scim_name->>'givenName' as "givenName", u.scim_name->>'familyName' as "familyName"`,
    );
    return row;
  });
}

export async function readChoice(db: Database | Transaction, id: string, owner?: Owner) {
  const scope = owner
    ? and(eq(c.organisationId, owner.organisationId), eq(c.userId, owner.userId))
    : and(isNotNull(c.authenticatedAt), isNull(c.outcome));
  const [row] = await db
    .select({ choice: c, tool: t })
    .from(c)
    .innerJoin(t, registered)
    .where(and(live(id), scope));
  return row;
}

export interface Selection {
  nonce: string;
  outcome: 'empty' | 'error' | 'chosen';
  title?: string;
  url?: string;
  /** The tool gave no address, so `url` is its own. */
  toolAddress?: true;
  custom?: Record<string, string>;
}

async function unchanged(tx: Transaction, tool: LtiToolRow) {
  const [now] = await tx
    .select()
    .from(t)
    .where(and(eq(t.id, tool.id), eq(t.organisationId, tool.organisationId), isNull(t.removedAt)))
    .for('share');
  return isDeepStrictEqual(now, tool);
}

// The binding is checked again at launch because an old API can change the address alone.
function parameters(
  { id: choiceId, toolId }: Choice,
  { outcome, url, toolAddress, custom }: Selection,
) {
  return outcome === 'chosen'
    ? JSON.stringify({ choiceId, toolId, url, toolAddress, custom: custom ?? {} })
    : null;
}

function nonceUsed(error: unknown) {
  return (
    error instanceof Error &&
    (error.cause as { constraint?: string })?.constraint === 'lti_choices_nonce'
  );
}

const resultExpiry = (outcome: Selection['outcome']) =>
  outcome === 'chosen' ? sql`clock_timestamp()+make_interval(secs=>${RESULT_SECONDS})` : undefined;

export async function finishChoice(
  db: Database,
  seen: { choice: Choice; tool: LtiToolRow },
  result: Selection,
  allowed: Allowed,
) {
  const { choice, tool } = seen;
  const { nonce, outcome, title, url } = result;
  try {
    return await db.transaction(async (tx) => {
      if (!(await author(tx, choice, allowed)) || !(await unchanged(tx, tool))) {
        return false;
      }
      const params = parameters(choice, result);
      const rows = await tx
        .update(c)
        .set({ nonce, outcome, title, url, params, expiresAt: resultExpiry(outcome) })
        .where(
          and(
            live(choice.id),
            eq(c.organisationId, tool.organisationId),
            eq(c.toolId, tool.id),
            eq(c.data, choice.data),
            isNotNull(c.authenticatedAt),
            isNull(c.outcome),
          ),
        )
        .returning({ id: c.id });
      return rows.length === 1;
    });
  } catch (error) {
    // Two different sessions can receive the same tool nonce at once.
    if (nonceUsed(error)) {
      return false;
    }
    throw error;
  }
}

export class ChoiceExpiredError extends Error {}
