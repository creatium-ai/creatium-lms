import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { organisations, supportRequests } from './schema.js';
import { type Database } from './sign-in.js';

/** Most requests one person may send in 15 minutes, and one company in a day. */
export const SUPPORT_LIMITS = { person: 5, company: 20 } as const;
const MOST_LISTED = 50;

export type SupportRequestRow = typeof supportRequests.$inferSelect;
export type NewSupportRequest = Pick<SupportRequestRow, 'subject' | 'message'>;

export interface SavedSupportRequest {
  request: SupportRequestRow;
  company: { name: string; slug: string | null };
}

/** The whole company's requests, newest first. */
export function listSupportRequests(
  db: Database,
  organisationId: string,
): Promise<SupportRequestRow[]> {
  return db
    .select()
    .from(supportRequests)
    .where(eq(supportRequests.organisationId, organisationId))
    .orderBy(desc(supportRequests.createdAt), desc(supportRequests.id))
    .limit(MOST_LISTED);
}

async function overLimit(tx: Transaction, { id, organisationId }: PeopleActor): Promise<boolean> {
  const ofCompany = eq(supportRequests.organisationId, organisationId);
  const since = (span: string) =>
    gt(supportRequests.createdAt, sql`statement_timestamp() - ${span}::interval`);
  const person = await tx.$count(
    supportRequests,
    and(ofCompany, eq(supportRequests.askedBy, id), since('15 minutes')),
  );
  const company = await tx.$count(supportRequests, and(ofCompany, since('1 day')));
  return person >= SUPPORT_LIMITS.person || company >= SUPPORT_LIMITS.company;
}

/** Kept before any email goes out, so a question is never lost to a mail server that is down. */
export function saveSupportRequest(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: NewSupportRequest,
): Promise<SavedSupportRequest | 'not_allowed' | 'too_many'> {
  return db.transaction(async (tx) => {
    // Holding the company's row makes two requests at once count one after the other.
    await holdOpenCompany(tx, actor.organisationId, 'no key update');
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    if (await overLimit(tx, actor)) {
      return 'too_many';
    }
    const { organisationId } = actor;
    const [company] = await tx
      .select({ name: organisations.name, slug: organisations.slug })
      .from(organisations)
      .where(eq(organisations.id, organisationId));
    const [request] = await tx
      .insert(supportRequests)
      .values({
        organisationId,
        askedBy: actor.id,
        subject: input.subject,
        message: input.message,
        createdAt: sql`statement_timestamp()`,
      })
      .returning();
    return { request, company };
  });
}

/** Called once the mail server took the email. */
export async function supportRequestEmailed(
  db: Database,
  { id, organisationId }: Pick<SupportRequestRow, 'id' | 'organisationId'>,
): Promise<void> {
  await db
    .update(supportRequests)
    .set({ emailedAt: sql`statement_timestamp()` })
    .where(and(eq(supportRequests.id, id), eq(supportRequests.organisationId, organisationId)));
}
