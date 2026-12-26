import { eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { dropWaiting } from '../mail-queue/index.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { dueReminderSettings } from '../schema.js';
import { type Database } from '../sign-in.js';

/** The kind in the mail queue. */
export const COURSE_DUE = 'course_due';

/** When a company reminds learners of a due date. */
export interface ReminderSettings {
  enabled: boolean;
  /** So many days before the due date, the first reminder first. */
  daysBefore: number[];
  /** So many days after it, the first reminder first. */
  daysAfter: number[];
}

const AT_FIRST: ReminderSettings = { enabled: false, daysBefore: [7, 1], daysAfter: [1, 7] };

const settingsOf = (db: Database, organisationId: string) => {
  const { enabled, daysBefore, daysAfter } = dueReminderSettings;
  return db
    .select({ enabled, daysBefore, daysAfter })
    .from(dueReminderSettings)
    .where(eq(dueReminderSettings.organisationId, organisationId));
};

export async function findReminderSettings(
  db: Database,
  organisationId: string,
): Promise<ReminderSettings> {
  return (await settingsOf(db, organisationId))[0] ?? AT_FIRST;
}

const inOrder = ({ enabled, daysBefore, daysAfter }: ReminderSettings): ReminderSettings => ({
  enabled,
  daysBefore: [...daysBefore].sort((one, other) => other - one),
  daysAfter: [...daysAfter].sort((one, other) => one - other),
});

async function write(
  tx: Transaction,
  organisationId: string,
  to: ReminderSettings,
  isNew: boolean,
) {
  await tx
    .insert(dueReminderSettings)
    .values({ organisationId, ...to })
    .onConflictDoUpdate({
      target: dueReminderSettings.organisationId,
      set: {
        ...to,
        // After a backup was put back it is tomorrow, and stays that.
        ...(isNew && { lookedAt: sql`greatest(${dueReminderSettings.lookedAt}, now())` }),
      },
    });
  if (!to.enabled) {
    // The mail server may accept it. Keep the row so it counts toward today's limit.
    await dropWaiting(tx, organisationId, COURSE_DUE, { keepSending: true });
  }
}

/**
 * Saving what is there already changes and records nothing. Turned on, the reminders begin with
 * those of today. Turned off, what still waits is gone.
 */
export function saveReminderSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: ReminderSettings,
): Promise<'saved' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    // A look at who has to be reminded holds the row too, so nothing is added after this.
    const [saved] = await settingsOf(tx, organisationId).for('no key update');
    const before = saved ?? AT_FIRST;
    const to = inOrder(wanted);
    if (JSON.stringify(inOrder(before)) !== JSON.stringify(to)) {
      await write(tx, organisationId, to, !before.enabled && to.enabled);
      await recordAudit(tx, actor, {
        action: 'reminders.changed',
        targetId: organisationId,
        details: {
          reminders: to.enabled ? 'on' : 'off',
          daysBefore: to.daysBefore.map(String),
          daysAfter: to.daysAfter.map(String),
        },
      });
    }
    return 'saved';
  });
}
