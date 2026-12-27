import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { recordConsent, type ConsentAnswer, type ConsentEvent } from '../consents.js';
import { lockPeople, openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { connectorConnections, consentEvents, consents } from '../schema.js';
import { type Database } from '../sign-in.js';

/** One source of a learner's consent, and every provider whose records it covers. */
export interface CoachSource extends Pick<ConsentAnswer, 'source' | 'noticeVersion'> {
  providers: readonly string[];
}

interface Person {
  organisationId: string;
  userId: string;
}

/** The version of the line that the person's yes stands for, or null while they have none. */
async function noticeAgreedTo(tx: Transaction, { userId }: Person, source: CoachSource['source']) {
  const [answer] = await tx
    .select({ noticeVersion: consentEvents.noticeVersion })
    .from(consents)
    .innerJoin(
      consentEvents,
      and(eq(consentEvents.userId, consents.userId), eq(consentEvents.source, consents.source)),
    )
    .where(
      and(eq(consents.userId, userId), eq(consents.source, source), eq(consents.granted, true)),
    )
    .orderBy(desc(consentEvents.recordedAt))
    .limit(1);
  return answer?.noticeVersion ?? null;
}

async function isStillUsed(tx: Transaction, person: Person, providers: readonly string[]) {
  const [used] = await tx
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.organisationId, person.organisationId),
        eq(connectorConnections.userId, person.userId),
        inArray(connectorConnections.provider, [...providers]),
        eq(connectorConnections.coachesMayUse, true),
      ),
    )
    .limit(1);
  return used !== undefined;
}

/** What a person said yes to, and when. */
export interface CoachYes {
  to: readonly CoachSource[];
  at: Date;
}

/** Whether a yes still stands. A no to any of its sources that was given after it ends it. */
export async function stillStands(tx: Transaction, person: Person, yes: CoachYes) {
  const sources = yes.to.map(({ source }) => source);
  const [no] = await tx
    .select({ id: consentEvents.id })
    .from(consentEvents)
    .where(
      and(
        eq(consentEvents.organisationId, person.organisationId),
        eq(consentEvents.userId, person.userId),
        inArray(consentEvents.source, sources),
        gt(consentEvents.recordedAt, yes.at),
        eq(consentEvents.granted, false),
      ),
    )
    .limit(1);
  return no === undefined;
}

/**
 * Keeps the person's consent for each source in step with their connections: a yes to one of them
 * is a yes to its sources, and a source without any such connection left becomes a no. A yes to a
 * newer line is recorded too, although they had already said yes to an older one.
 */
export async function settleConsents(
  tx: Transaction,
  person: Person,
  sources: readonly CoachSource[],
  granted: boolean,
): Promise<void> {
  for (const { source, noticeVersion, providers } of sources) {
    const agreedTo = await noticeAgreedTo(tx, person, source);
    const changes = granted ? agreedTo !== noticeVersion : agreedTo !== null;
    if (changes && (granted || !(await isStillUsed(tx, person, providers)))) {
      await recordConsent(tx, { ...person, source, granted, noticeVersion });
    }
  }
}

/**
 * Records an answer for a whole source. A no also turns off every account of the person that the
 * source covers, so that a later yes to one of them does not bring the others back.
 */
export function answerSource(
  db: Database,
  answer: ConsentAnswer,
  providers: readonly string[],
): Promise<ConsentEvent> {
  return db.transaction(async (tx) => {
    // Held as for one account, so a yes at the same moment is seen. Nobody is refused a no here.
    await lockPeople(tx, answer.organisationId, [answer.userId]);
    if (!answer.granted && providers.length > 0) {
      await tx
        .update(connectorConnections)
        .set({ coachesMayUse: false })
        .where(
          and(
            eq(connectorConnections.organisationId, answer.organisationId),
            eq(connectorConnections.userId, answer.userId),
            inArray(connectorConnections.provider, [...providers]),
            eq(connectorConnections.coachesMayUse, true),
          ),
        );
    }
    return recordConsent(tx, answer);
  });
}

/** The person's own answer for one of their connections. */
export function answerCoachUse(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  answer: { provider: string; allowed: boolean; sources: readonly CoachSource[] },
): Promise<'saved' | 'not_allowed' | 'not_found'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const person = { organisationId: actor.organisationId, userId: actor.id };
    const changed = await tx
      .update(connectorConnections)
      .set({ coachesMayUse: answer.allowed })
      .where(
        and(
          eq(connectorConnections.organisationId, person.organisationId),
          eq(connectorConnections.userId, person.userId),
          eq(connectorConnections.provider, answer.provider),
        ),
      )
      .returning({ id: connectorConnections.id });
    if (changed.length === 0) {
      return 'not_found';
    }
    await settleConsents(tx, person, answer.sources, answer.allowed);
    return 'saved';
  });
}
