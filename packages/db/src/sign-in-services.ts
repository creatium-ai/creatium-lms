import { asc, eq } from 'drizzle-orm';
import { nobodyIn } from './audit-actor.js';
import { recordAudit, type Transaction } from './audit.js';
import { organisations, signInServices } from './schema.js';
import { type Database } from './sign-in.js';

/** `COMPANY_SIGN_UP_PROVIDERS`: the services trusted for every organisation, by alias. */
export const trustedServices = (env: Readonly<Record<string, string | undefined>>): string[] =>
  (env.COMPANY_SIGN_UP_PROVIDERS ?? 'google').split(',').map((one) => one.trim());

/** The one organisation a sign-in service speaks for, by its alias on the sign-in server. */
export async function organisationOfService(
  db: Database,
  alias: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ organisationId: signInServices.organisationId })
    .from(signInServices)
    .where(eq(signInServices.alias, alias));
  return found?.organisationId;
}

/** Whether an organisation has a sign-in service of its own, which knows its people. */
export async function hasSignInService(db: Database, organisationId: string): Promise<boolean> {
  const [found] = await db
    .select({ alias: signInServices.alias })
    .from(signInServices)
    .where(eq(signInServices.organisationId, organisationId))
    .limit(1);
  return found !== undefined;
}

export function listServices(db: Database) {
  return db
    .select({ alias: signInServices.alias, slug: organisations.slug, name: organisations.name })
    .from(signInServices)
    .innerJoin(organisations, eq(organisations.id, signInServices.organisationId))
    .orderBy(asc(signInServices.alias));
}

type ServiceChange = 'organisation.sign_in_service_set' | 'organisation.sign_in_service_removed';

const recordChange = (tx: Transaction, organisationId: string, action: ServiceChange) =>
  recordAudit(tx, nobodyIn(organisationId), { action, targetId: organisationId, details: {} });

/** Never moves a service that is another organisation's: that has to be taken off it first. */
export function setService(
  db: Database,
  alias: string,
  slug: string,
): Promise<'set' | 'missing' | 'taken'> {
  return db.transaction(async (tx) => {
    const [company] = await tx
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.slug, slug));
    if (!company) {
      return 'missing';
    }
    const added = await tx
      .insert(signInServices)
      .values({ alias, organisationId: company.id })
      .onConflictDoNothing()
      .returning({ alias: signInServices.alias });
    if (added.length > 0) {
      await recordChange(tx, company.id, 'organisation.sign_in_service_set');
    }
    return (await organisationOfService(tx, alias)) === company.id ? 'set' : 'taken';
  });
}

export function removeService(db: Database, alias: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(signInServices)
      .where(eq(signInServices.alias, alias))
      .returning({ organisationId: signInServices.organisationId });
    if (gone) {
      await recordChange(tx, gone.organisationId, 'organisation.sign_in_service_removed');
    }
    return gone !== undefined;
  });
}
