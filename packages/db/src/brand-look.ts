import { and, eq, ne, or, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { brandLooks, organisations } from './schema.js';
import { type Database } from './sign-in.js';

export type BrandLookRow = Pick<typeof brandLooks.$inferSelect, 'mainColor' | 'accentColor'>;
export type LearnerThemeRow = (typeof organisations.$inferSelect)['learnerTheme'];

export async function saveBrandLook(
  db: Database,
  actor: AuditActor,
  look: Partial<BrandLookRow>,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    const [changed] = await tx
      .insert(brandLooks)
      // Defaults apply only on insert. On conflict Postgres updates just the submitted columns.
      .values({ organisationId, mainColor: '#10515A', accentColor: '#D9A73E', ...look })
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
      return;
    }
    await recordAudit(tx, actor, {
      action: 'brand.look_changed',
      targetId: organisationId,
      details: {},
    });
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
