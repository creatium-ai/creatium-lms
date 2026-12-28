import { asc, eq, sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { currentStorageBytes } from '../company-storage.js';
import { giveUpMove, isPausedForMove } from '../move/move-out.js';
import { organisations } from '../schema.js';
import { type Database } from '../sign-in.js';

/** Closed by a move that finished, and not opened since. */
const moved = sql<boolean>`exists (select 1 from company_moves where organisation_id = organisations.id and finished_at = organisations.closed_at)`;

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
      storage: currentStorageBytes(),
      moved,
    })
    .from(organisations)
    .orderBy(asc(name), asc(organisations.id));
}

/**
 * Repeat requests leave the original timestamp and audit record intact. A move of the company ends
 * with the operator's decision, so nothing the new LMS asks for later can undo it. `had_moved`: the
 * company is open again although it works in another LMS.
 */
export function setCompanyClosed(db: Database, slug: string, closed: boolean) {
  return db.transaction(async (tx) => {
    const [company] = await tx
      .select({ id: organisations.id, closedAt: organisations.closedAt, moved })
      .from(organisations)
      .where(eq(organisations.slug, slug))
      .for('no key update');
    if (!company) {
      return 'missing';
    }
    const asWanted = (company.closedAt !== null) === closed;
    // Closed only for a move, so not by the operator yet.
    if (asWanted && !(await isPausedForMove(tx, company.id))) {
      return 'unchanged';
    }
    await giveUpMove(tx, company.id);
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
    return company.moved ? 'had_moved' : 'changed';
  });
}
