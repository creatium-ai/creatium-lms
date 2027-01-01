import { and, eq, isNull } from 'drizzle-orm';
import { recordAudit, type AuditActor } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { organisations, users } from './schema.js';
import type { Database } from './sign-in.js';

/** Recheck the active person and open LMS at the time they request a link. */
export async function desktopLinkFor(
  db: Database,
  person: { id: string; organisationId: string; email: string },
  subject: string,
) {
  const [row] = await db
    .select({ slug: organisations.slug, learner: organisations.desktopApp })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(
      and(
        eq(users.id, person.id),
        eq(users.organisationId, person.organisationId),
        eq(users.externalId, subject),
        eq(users.email, person.email),
        eq(users.status, 'active'),
        isNull(organisations.closedAt),
      ),
    );
  return row;
}

/** The company's name and theme, and whether its people are offered the desktop app. */
export async function companyShown(db: Database, organisationId: string) {
  const [{ desktopApp, layout, ...company }] = await db
    .select({
      name: organisations.name,
      theme: organisations.learnerTheme,
      desktopApp: organisations.desktopApp,
      layout: organisations.learnerLayout,
    })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  return {
    ...company,
    ...(desktopApp && { desktopApp: true as const }),
    ...(layout && { layout }),
  };
}

export async function showDesktopApp(
  db: Database,
  actor: AuditActor,
  visible: boolean,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    await holdOpenCompany(tx, organisationId, 'no key update');
    await tx
      .update(organisations)
      .set({ desktopApp: visible })
      .where(eq(organisations.id, organisationId));
    await recordAudit(tx, actor, {
      action: 'brand.desktop_changed',
      targetId: organisationId,
      details: {},
    });
  });
}
