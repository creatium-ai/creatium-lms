import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { type Held } from '../people/change.js';
import { type PeopleActor } from '../people/types.js';
import { personInvites } from '../schema.js';
import { isLive } from './end.js';
import { type InviteMailOutcome, type NewLink, type RelinkTried } from './types.js';

// NULL belongs to links from before 0090, whose mail may already have arrived. Reserve the
// Unix epoch for a link we know is still queued. Only beginInviteMail writes an actual start.
export const QUEUED_MAIL = new Date(0);

/** Invited, never signed in, not deactivated: the only people a link is made for. */
export const isWaiting = ({ row }: Pick<Held, 'row'>): boolean =>
  row.status === 'invited' && row.externalId === null;

// Read under the lock on the person, so two requests at once see each other.
export async function liveInviteOf(tx: Transaction, userId: string) {
  const [invite] = await tx
    .select({
      id: personInvites.id,
      lastSentAt: personInvites.lastSentAt,
      expiresAt: personInvites.expiresAt,
      lastMailOutcome: personInvites.lastMailOutcome,
    })
    .from(personInvites)
    .where(and(eq(personInvites.userId, userId), isLive));
  return invite;
}

/** Nobody, when people join by themselves. */
type LinkMaker = Pick<PeopleActor, 'organisationId'> & { id: string | null };

async function firstLink(tx: Transaction, actor: LinkMaker, userId: string, link: NewLink) {
  const [row] = await tx
    .insert(personInvites)
    .values({
      organisationId: actor.organisationId,
      userId,
      tokenHash: link.tokenHash,
      invitedBy: actor.id,
      createdAt: link.now,
      mailBegunAt: QUEUED_MAIL,
      lastSentAt: link.now,
      expiresAt: link.expiresAt,
    })
    .returning({ id: personInvites.id, sendCount: personInvites.sendCount });
  return row;
}

async function nextLink(tx: Transaction, inviteId: string, link: NewLink) {
  const [row] = await tx
    .update(personInvites)
    .set({
      tokenHash: link.tokenHash,
      lastSentAt: link.now,
      expiresAt: link.expiresAt,
      sendCount: sql`${personInvites.sendCount} + 1`,
      lastMailOutcome: null,
      mailBegunAt: QUEUED_MAIL,
    })
    .where(eq(personInvites.id, inviteId))
    .returning({ id: personInvites.id, sendCount: personInvites.sendCount });
  return row;
}

/** Who changed the person's invite. No link. */
export const recordInviteChange = (tx: Transaction, actor: AuditActor, personId: string) =>
  recordAudit(tx, actor, {
    action: 'person.updated',
    targetId: personId,
    details: { changed: ['invite'] },
  });

type LiveInvite = NonNullable<Awaited<ReturnType<typeof liveInviteOf>>>;

/** Nothing was mailed: the mail did not go out, or mail is off and the link was only shown. */
export const wasNotMailed = (outcome: InviteMailOutcome | null): boolean =>
  outcome === 'failed' || outcome === 'not_configured';

// The wait is there to keep mail from piling up, so a link that no longer opens holds nobody
// back, and neither does one that was never mailed. No answer yet may still be a mail.
const holdsBack = (live: LiveInvite, now: Date): boolean =>
  now < live.expiresAt && !wasNotMailed(live.lastMailOutcome);

const nextLinkAt = (live: LiveInvite, link: NewLink): Date =>
  new Date(live.lastSentAt.getTime() + link.minGapMs);

/**
 * Makes the link a waiting person holds: their first, or a new one in place of the one before,
 * which stops working. The caller holds the lock on the person.
 */
export async function issueLink(
  tx: Transaction,
  actor: PeopleActor,
  person: Held['row'],
  link: NewLink,
): Promise<RelinkTried> {
  const live = await liveInviteOf(tx, person.id);
  const nextAt = live && holdsBack(live, link.now) && nextLinkAt(live, link);
  if (nextAt && link.now < nextAt) {
    return { ok: false, refused: 'too_soon', nextAt };
  }
  const row = live
    ? await nextLink(tx, live.id, link)
    : await firstLink(tx, actor, person.id, link);
  const invite = {
    inviteId: row.id,
    email: person.email,
    sentAt: link.now,
    sendCount: row.sendCount,
  };
  return { ok: true, invite };
}

/**
 * The link of somebody who is on the page already and goes on with it at once. No mail has it, so
 * it holds back no later one. The caller holds the lock on the person.
 */
export async function setLinkInHand(
  tx: Transaction,
  { organisationId, userId }: { organisationId: string; userId: string },
  link: NewLink,
): Promise<void> {
  const live = await liveInviteOf(tx, userId);
  const { id } = live
    ? await nextLink(tx, live.id, link)
    : await firstLink(tx, { organisationId, id: null }, userId, link);
  await tx
    .update(personInvites)
    .set({ lastMailOutcome: 'not_configured' })
    .where(eq(personInvites.id, id));
}
