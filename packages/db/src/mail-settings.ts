import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from './audit.js';
import { requireOpenCompany } from './company-access.js';
import { type SealedKey } from './connectors/connections.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { mailSettings, mailTestAttempts, organisations, roleAssignments, users } from './schema.js';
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

/** The roles the admin holds, kept until the change is saved: a group may be giving one away now. */
async function holdRoles(tx: Transaction, { id, organisationId }: PeopleActor) {
  const { role, userId, orgUnitId } = roleAssignments;
  const mine = and(
    eq(roleAssignments.organisationId, organisationId),
    eq(userId, id),
    isNull(orgUnitId),
  );
  const rows = await tx.select({ role }).from(roleAssignments).where(mine).for('key share');
  return rows.map((row) => row.role);
}

export async function mayChangeInstall(tx: Transaction, actor: PeopleActor, policy: PeoplePolicy) {
  // The admin first, as in a company move: it holds its admin and then adds the company.
  if (!(await openScene(tx, actor, policy)) || !policy.mayAct(await holdRoles(tx, actor))) {
    return false;
  }
  // The company before the move into it, in the order of a move that is canceled at the same time.
  // No stronger lock: whoever changes the company holds the table, and would wait for this row.
  const own = eq(organisations.id, actor.organisationId);
  await tx.select({ id: organisations.id }).from(organisations).where(own).for('key share');
  // Prevent a second organisation arriving between the count and the change.
  await tx.execute(sql`lock table organisations in share mode`);
  // From here nobody closes the company either.
  await requireOpenCompany(tx, actor.organisationId);
  return singleOrganisation(tx);
}

/** When the settings the admin saw were saved; null for none. Left out, nothing is compared. */
export type SeenMail = Date | null | undefined;

// JavaScript keeps milliseconds and the database more, so the times are compared here.
export const isMailAsSeen = (row: MailSettingsRow | undefined, seen: SeenMail): boolean =>
  seen === undefined || row?.updatedAt.getTime() === seen?.getTime();

/** Holds back every other change, also while there is no row to hold on to. */
async function lockedSettings(tx: Transaction): Promise<MailSettingsRow | undefined> {
  await tx.execute(sql`lock table mail_settings in share row exclusive mode`);
  return findMailSettings(tx);
}

export interface MailEdit {
  seen?: SeenMail;
  /** For a blank password, the sealed value the API opened for this edit. */
  previous?: string;
  /**
   * Whether a row is what this same save made, as when its answer was lost and it came again. It is
   * written once more all the same, and not recorded twice.
   */
  isSaved?: (row: MailSettingsRow) => boolean;
}

// An edit that reuses a password must never bring a replaced or deleted one back.
const keepsPassword = (
  row: MailSettingsRow | undefined,
  { host, username }: MailSettingsInput,
  previous: string,
): boolean => row?.host === host && row.username === username && row.sealedPassword === previous;

export function saveMailSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: MailSettingsInput,
  { seen, previous, isSaved }: MailEdit = {},
): Promise<MailSettingsRow | 'not_allowed' | 'changed_meanwhile'> {
  return db.transaction(async (tx) => {
    if (!(await mayChangeInstall(tx, actor, policy))) {
      return 'not_allowed';
    }
    const current = await lockedSettings(tx);
    const same = current && isSaved?.(current) ? current : undefined;
    if (!isMailAsSeen(current, seen)) {
      return same ?? 'changed_meanwhile';
    }
    if (previous && !keepsPassword(current, input, previous)) {
      return 'changed_meanwhile';
    }
    const values = { ...input, updatedBy: actor.id, updatedAt: new Date() };
    const [saved] = await tx
      .insert(mailSettings)
      .values(values)
      .onConflictDoUpdate({ target: mailSettings.id, set: values })
      .returning();
    if (!same) {
      await recordAudit(tx, actor, {
        action: 'mail_settings.saved',
        targetId: actor.organisationId,
        details: { host: saved.host, sender: saved.fromAddress },
      });
    }
    return saved;
  });
}

export function removeMailSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  seen?: SeenMail,
): Promise<'done' | 'not_allowed' | 'changed_meanwhile'> {
  return db.transaction(async (tx) => {
    if (!(await mayChangeInstall(tx, actor, policy))) {
      return 'not_allowed';
    }
    const current = await lockedSettings(tx);
    if (current && !isMailAsSeen(current, seen)) {
      return 'changed_meanwhile';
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
