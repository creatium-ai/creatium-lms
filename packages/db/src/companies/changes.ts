import { asc, eq, sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { companyStorageBytes } from '../company-storage.js';
import { organisations } from '../schema.js';
import { type Database } from '../sign-in.js';

export function listCompanies(db: Database) {
  const { slug, name, createdAt, closedAt } = organisations;
  return db
    .select({
      slug,
      name,
      createdAt,
      closedAt,
      people:
        sql<number>`(select count(*) from users where organisation_id = organisations.id and status <> 'deactivated')`.mapWith(
          Number,
        ),
      storage: companyStorageBytes,
    })
    .from(organisations)
    .orderBy(asc(name), asc(organisations.id));
}

/** Repeat requests leave the original timestamp and audit record intact. */
export function setCompanyClosed(db: Database, slug: string, closed: boolean) {
  return db.transaction(async (tx) => {
    const [company] = await tx
      .select({ id: organisations.id, closedAt: organisations.closedAt })
      .from(organisations)
      .where(eq(organisations.slug, slug))
      .for('no key update');
    if (!company) {
      return 'missing';
    }
    if ((company.closedAt !== null) === closed) {
      return 'unchanged';
    }
    await tx
      .update(organisations)
      .set({ closedAt: closed ? sql`clock_timestamp()` : null })
      .where(eq(organisations.id, company.id));
    await recordAudit(
      tx,
      { organisationId: company.id, id: null, requestId: null },
      {
        action: closed ? 'organisation.closed' : 'organisation.reopened',
        targetId: company.id,
        details: {},
      },
    );
    return 'changed';
  });
}
