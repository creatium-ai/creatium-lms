import { and, eq, sql } from 'drizzle-orm';
import { recordAudit } from './audit.js';
import { changeByHand } from './change-by-hand.js';
import { holdOpenCompany } from './company-access.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

type Person = Pick<PeopleActor, 'id' | 'organisationId'>;

const isPerson = ({ id, organisationId }: Person) =>
  and(eq(users.id, id), eq(users.organisationId, organisationId));

/** What a person chose, and what their company did. Undefined when nobody has this id there. */
export async function findLanguages(
  db: Database,
  person: Person,
): Promise<{ own: string | null; company: string | null } | undefined> {
  const [row] = await db
    .select({ own: users.language, company: organisations.language })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(isPerson(person));
  return row as typeof row | undefined;
}

/** Only the person sees it, so the audit log does not say it. Null: the company's again. */
export async function saveOwnLanguage(
  db: Database,
  person: Person,
  language: string | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    // The person before the company, like every change of an admin, or the two could wait in a ring.
    await tx
      .update(users)
      // Nothing that a directory or an admin looks at has changed.
      .set({ language, updatedAt: sql`${users.updatedAt}` })
      .where(isPerson(person));
    await holdOpenCompany(tx, person.organisationId, 'share');
  });
}

/** False when the actor may not. Saving what is there already records nothing. */
export function saveCompanyLanguage(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  language: string,
): Promise<boolean> {
  return changeByHand(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return false;
    }
    const { organisationId } = actor;
    await holdOpenCompany(tx, organisationId, 'no key update');
    const isCompany = eq(organisations.id, organisationId);
    const [now] = await tx
      .select({ language: organisations.language })
      .from(organisations)
      .where(isCompany);
    if (now.language !== language) {
      await tx.update(organisations).set({ language }).where(isCompany);
      await recordAudit(tx, actor, {
        action: 'organisation.language_changed',
        targetId: organisationId,
        details: { language },
      });
    }
    return true;
  });
}
