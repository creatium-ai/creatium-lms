import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { communityPosts, communityReports } from '../schema.js';
import { type Database } from '../sign-in.js';
import { IN_COURSE } from './audit.js';
import { emptyHeld } from './own.js';
import { getCommunitySettings } from './settings.js';
import { type HeldPost, holdPost, mayRead, mayReadReported } from './space.js';

/** How many posts stay at the top of one list. */
export const PINNED = 3;

/** `full`: as many posts as can be are pinned already. */
export type ModerationResult = 'done' | 'not_found' | 'not_allowed' | 'full';
type Did = keyof typeof IN_COURSE;
/** What was done, for the record. `done`: it stood so already, which is recorded nowhere. */
type Step = (
  tx: Transaction,
  held: HeldPost,
) => Promise<Did | Exclude<ModerationResult, 'not_allowed'>>;

const RESULTS = ['done', 'not_found', 'full'] as const;
const isResult = (outcome: string): outcome is (typeof RESULTS)[number] =>
  (RESULTS as readonly string[]).includes(outcome);

/** Who runs a space, as far as the caller is one of them. */
export interface SpaceRules {
  /** For the space of the whole company. */
  company?: PeoplePolicy;
  /** For the space of any course. */
  courses?: PeoplePolicy;
}

/**
 * One change by somebody who runs the space. Whether they still may is asked again here, with the
 * company held. The settings are held too: two people who pin at once come one after the other.
 */
const moderate = (
  db: Database,
  actor: PeopleActor,
  { company, courses }: SpaceRules,
  { id, step, rule: readable = mayRead }: { id: string; step: Step; rule?: typeof mayRead },
): Promise<ModerationResult> =>
  db.transaction(async (tx): Promise<ModerationResult> => {
    const rule = courses ?? company;
    const scene = rule && (await openScene(tx, actor, rule));
    await holdOpenCompany(tx, actor.organisationId, 'share');
    if (!scene) {
      return 'not_allowed';
    }
    await getCommunitySettings(tx, actor.organisationId, 'no key update');
    const me = { ...actor, runsCourses: courses !== undefined };
    const held = await holdPost(tx, me, id, readable);
    if (!held) {
      return 'not_found';
    }
    const policy = held.courseId === null ? company : courses;
    if (!policy || !(await stillAllowed({ ...scene, policy }))) {
      return 'not_allowed';
    }
    const outcome = await step(tx, held);
    if (isResult(outcome)) {
      return outcome;
    }
    const where =
      held.courseId === null
        ? { action: outcome, targetId: actor.organisationId }
        : { action: IN_COURSE[outcome], targetId: held.courseId };
    await recordAudit(tx, actor, { ...where, details: {} });
    return 'done';
  });

/** Ends the reports of one post or reply, with the text in them when it is deleted. */
async function endReports(tx: Transaction, actor: PeopleActor, { id }: HeldPost): Promise<boolean> {
  const { organisationId } = actor;
  const these = and(
    eq(communityReports.organisationId, organisationId),
    eq(communityReports.postId, id),
  );
  const gone = await tx
    .delete(communityReports)
    .where(these)
    .returning({ id: communityReports.id });
  return gone.length > 0;
}

const REMOVED = 'community.post_removed';
/** What its writer deleted already: nothing is left of it, unless the actor is that writer. */
const endOfDeleted = async (tx: Transaction, actor: PeopleActor, held: HeldPost) =>
  held.authorId !== actor.id && (await endReports(tx, actor, held)) ? REMOVED : 'not_found';

/**
 * Takes away a post with all its replies, or one reply, and the reports of all of it. Only those of
 * what the actor wrote stay, for the other admins. Of what is deleted already, its text goes.
 */
export const removeCommunityPost = (
  db: Database,
  actor: PeopleActor,
  rules: SpaceRules,
  id: string,
) =>
  moderate(db, actor, rules, {
    id,
    rule: mayReadReported,
    step: async (tx, held) => {
      if (held.text === null) {
        return endOfDeleted(tx, actor, held);
      }
      await tx.execute(sql`delete from community_reports r using community_posts p
        where r.organisation_id = ${actor.organisationId} and p.id = r.post_id
          and p.organisation_id = r.organisation_id and (p.id = ${held.id} or p.parent_id = ${held.id})
          and p.author_id is distinct from ${actor.id}`);
      await emptyHeld(tx, actor.organisationId, held);
      return REMOVED;
    },
  });

const ofPost = (actor: PeopleActor, id: string) =>
  and(eq(communityPosts.organisationId, actor.organisationId), eq(communityPosts.id, id));

/** Nobody can reply to a closed post. What is there stays readable. */
export const closeCommunityPost = (
  db: Database,
  actor: PeopleActor,
  rules: SpaceRules,
  { id, closed }: { id: string; closed: boolean },
) =>
  moderate(db, actor, rules, {
    id,
    step: async (tx, held) => {
      if (held.postId !== held.id) {
        return 'not_found';
      }
      if (held.closed === closed) {
        return 'done';
      }
      const closedAt = closed ? sql`now()` : null;
      await tx.update(communityPosts).set({ closedAt }).where(ofPost(actor, held.id));
      return closed ? 'community.post_closed' : 'community.post_opened';
    },
  });

const countPinned = (tx: Transaction, organisationId: string, courseId: string | null) =>
  tx.$count(
    communityPosts,
    and(
      eq(communityPosts.organisationId, organisationId),
      sql`${communityPosts.courseId} is not distinct from ${courseId}::uuid
        and ${communityPosts.pinnedAt} is not null`,
    ),
  );

/** Keeps a post at the top of the list, for as long as somebody lets it. */
export const pinCommunityPost = (
  db: Database,
  actor: PeopleActor,
  rules: SpaceRules,
  { id, pinned }: { id: string; pinned: boolean },
) =>
  moderate(db, actor, rules, {
    id,
    step: async (tx, held) => {
      if (held.postId !== held.id) {
        return 'not_found';
      }
      if (held.pinned === pinned) {
        return 'done';
      }
      const { organisationId } = actor;
      if (pinned && (await countPinned(tx, organisationId, held.courseId)) >= PINNED) {
        return 'full';
      }
      const pinnedAt = pinned ? sql`now()` : null;
      await tx.update(communityPosts).set({ pinnedAt }).where(ofPost(actor, held.id));
      return pinned ? 'community.post_pinned' : 'community.post_unpinned';
    },
  });

/**
 * Leaves the post as it is and takes it off the list of reports. What is deleted already can't be
 * left: it goes for good. Not for one's own post.
 */
export const closeCommunityReports = (
  db: Database,
  actor: PeopleActor,
  rules: SpaceRules,
  id: string,
) =>
  moderate(db, actor, rules, {
    id,
    rule: mayReadReported,
    step: async (tx, held) => {
      if (held.text === null) {
        return endOfDeleted(tx, actor, held);
      }
      const ended = held.authorId !== actor.id && (await endReports(tx, actor, held));
      return ended ? 'community.reports_closed' : 'not_found';
    },
  });
