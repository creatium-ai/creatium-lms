import { and, eq, ne, or, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { movedFields } from './moved-since.js';
import { brandLooks, organisations } from './schema.js';
import { type Database } from './sign-in.js';

export type BrandLookRow = Pick<typeof brandLooks.$inferSelect, 'mainColor' | 'accentColor'>;
export type LearnerThemeRow = (typeof organisations.$inferSelect)['learnerTheme'];

const DEFAULT_LOOK = { mainColor: '#10515A', accentColor: '#D9A73E' };

async function currentLook(db: Database, organisationId: string): Promise<BrandLookRow> {
  const [current] = await db
    .select({ mainColor: brandLooks.mainColor, accentColor: brandLooks.accentColor })
    .from(brandLooks)
    .where(eq(brandLooks.organisationId, organisationId));
  return current ?? DEFAULT_LOOK;
}

/** False when a color being changed no longer matches what the editor saw. */
export async function saveBrandLook(
  db: Database,
  actor: AuditActor,
  look: Partial<BrandLookRow>,
  seen: Partial<BrandLookRow> = {},
): Promise<boolean> {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    // The company also serializes first saves, when there is no look row to lock yet.
    await holdOpenCompany(tx, organisationId, 'no key update');
    const guarded = seen.mainColor !== undefined || seen.accentColor !== undefined;
    if (guarded && movedFields(await currentLook(tx, organisationId), look, seen).length) {
      return false;
    }
    const [changed] = await tx
      .insert(brandLooks)
      // Defaults apply only on insert. On conflict Postgres updates just the submitted columns.
      .values({ organisationId, ...DEFAULT_LOOK, ...look })
      .onConflictDoUpdate({
        target: brandLooks.organisationId,
        set: { ...look, updatedAt: sql`now()` },
        setWhere:
          or(
            look.mainColor === undefined ? undefined : ne(brandLooks.mainColor, look.mainColor),
            look.accentColor === undefined
              ? undefined
              : ne(brandLooks.accentColor, look.accentColor),
          ) ?? sql`false`,
      })
      .returning({ id: brandLooks.organisationId });
    if (!changed) {
      return true;
    }
    await recordAudit(tx, actor, {
      action: 'brand.look_changed',
      targetId: organisationId,
      details: {},
    });
    return true;
  });
}

/** Sets the one theme every learner of the organization sees; null for the default. */
export async function saveLearnerTheme(
  db: Database,
  actor: AuditActor,
  theme: LearnerThemeRow,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(organisations)
      .set({ learnerTheme: theme })
      .where(
        and(
          eq(organisations.id, organisationId),
          sql`${organisations.learnerTheme} is distinct from ${theme}`,
        ),
      )
      .returning({ id: organisations.id });
    if (!changed) {
      return;
    }
    await recordAudit(tx, actor, {
      action: 'brand.theme_changed',
      targetId: organisationId,
      details: {},
    });
  });
}
