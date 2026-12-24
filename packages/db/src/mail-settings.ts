import { and, eq, lte, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from './audit.js';
import { type SealedKey } from './connectors/connections.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { mailSettings, mailTestAttempts, organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

export type MailSettingsRow = typeof mailSettings.$inferSelect;
export type MailSettingsInput = Omit<MailSettingsRow, 'id' | 'updatedBy' | 'updatedAt'>;

/** Closed organisations still share the installation and could be reopened. */
export async function singleOrganisation(db: Database): Promise<boolean> {
  const rows = await db.select({ id: organisations.id }).from(organisations).limit(2);
  return rows.length === 1;
}

/** Contains a sealed credential. The API returns only the non-secret fields to an admin. */
export async function findMailSettings(db: Database): Promise<MailSettingsRow | undefined> {
  const [row] = await db.select().from(mailSettings);
  return row;
}

async function mayChange(tx: Transaction, actor: PeopleActor, policy: PeoplePolicy) {
  // Prevent a second organisation arriving between the count and the change.
  await tx.execute(sql`lock table organisations in share mode`);
  return (await singleOrganisation(tx)) && (await openScene(tx, actor, policy));
}

export function saveMailSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: MailSettingsInput,
  /** For a blank password, the sealed value the API opened for this edit. */
  previous?: string,
): Promise<MailSettingsRow | 'not_allowed' | 'password_changed'> {
  return db.transaction(async (tx) => {
    if (!(await mayChange(tx, actor, policy))) {
      return 'not_allowed';
    }
    const values = { ...input, updatedBy: actor.id, updatedAt: new Date() };
    // An edit that reuses a password must never bring a replaced or deleted one back.
    const [saved] = previous
      ? await tx
          .update(mailSettings)
          .set(values)
          .where(
            and(
              eq(mailSettings.host, input.host),
              eq(mailSettings.username, input.username),
              eq(mailSettings.sealedPassword, previous),
            ),
          )
          .returning()
      : await tx
          .insert(mailSettings)
          .values(values)
          .onConflictDoUpdate({ target: mailSettings.id, set: values })
          .returning();
    if (!saved) {
      return 'password_changed';
    }
    await recordAudit(tx, actor, {
      action: 'mail_settings.saved',
      targetId: actor.organisationId,
      details: { host: saved.host, sender: saved.fromAddress },
    });
    return saved;
  });
}

export function removeMailSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
): Promise<'done' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await mayChange(tx, actor, policy))) {
      return 'not_allowed';
    }
    const [removed] = await tx.delete(mailSettings).returning({
      host: mailSettings.host,
      sender: mailSettings.fromAddress,
    });
    if (removed) {
      await recordAudit(tx, actor, {
        action: 'mail_settings.removed',
        targetId: actor.organisationId,
        details: removed,
      });
    }
    return 'done';
  });
}

/** A concurrent administrator change must win over a key rotation. */
export async function resealMailPassword(
  db: Database,
  before: MailSettingsRow,
  sealed: SealedKey,
): Promise<void> {
  if (before.sealedPassword !== null) {
    await db
      .update(mailSettings)
      .set({ sealedPassword: sealed.sealedKey, sealedWith: sealed.sealedWith })
      .where(eq(mailSettings.sealedPassword, before.sealedPassword));
  }
}

/** Lock the person first so two servers cannot both take the last test message. */
export function takeMailTest(db: Database, userId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [person] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for('no key update');
    if (!person) {
      return false;
    }
    const cutoff = sql`statement_timestamp() - interval '15 minutes'`;
    await tx.delete(mailTestAttempts).where(lte(mailTestAttempts.attemptedAt, cutoff));
    const attempts = await tx.$count(mailTestAttempts, eq(mailTestAttempts.userId, userId));
    if (attempts >= 5) {
      return false;
    }
    await tx.insert(mailTestAttempts).values({ userId });
    return true;
  });
}
