import { eq, sql } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { recordAudit, type Transaction } from '../audit.js';
import { dropWaiting } from '../mail-queue/index.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { dueReminderSettings } from '../schema.js';
import { type Database } from '../sign-in.js';

/** The kinds of email in the mail queue: one to learners, and two to managers once a week. */
export const COURSE_DUE = 'course_due';
export const TEAM_LATE = 'team_late';
export const TEAM_FINISHED = 'team_finished';

/** When a company reminds learners and managers about due dates. */
export interface ReminderSettings {
  enabled: boolean;
  /** Also tell managers about overdue courses while reminders are on. */
  managers: boolean;
  /** Also tell managers who finished a course last week, while reminders are on. */
  completions: boolean;
  /** So many days before the due date, the first reminder first. */
  daysBefore: number[];
  /** So many days after it, the first reminder first. */
  daysAfter: number[];
}

const AT_FIRST: ReminderSettings = {
  enabled: false,
  managers: false,
  completions: false,
  daysBefore: [7, 1],
  daysAfter: [1, 7],
};

const settingsOf = (db: Database, organisationId: string) => {
  const { enabled, managersSince, completionsSince, daysBefore, daysAfter } = dueReminderSettings;
  const managers = sql<boolean>`${managersSince} is not null`;
  const completions = sql<boolean>`${completionsSince} is not null`;
  return db
    .select({ enabled, managers, completions, daysBefore, daysAfter })
    .from(dueReminderSettings)
    .where(eq(dueReminderSettings.organisationId, organisationId));
};

export async function findReminderSettings(
  db: Database,
  organisationId: string,
): Promise<ReminderSettings> {
  return (await settingsOf(db, organisationId))[0] ?? AT_FIRST;
}

const inOrder = ({
  enabled,
  managers,
  completions,
  daysBefore,
  daysAfter,
}: ReminderSettings): ReminderSettings => ({
  enabled,
  managers,
  completions,
  daysBefore: [...daysBefore].sort((one, other) => other - one),
  daysAfter: [...daysAfter].sort((one, other) => one - other),
});

const startOf = (isOn: boolean) => (isOn ? sql`now()` : null);
/** Start again only when either switch comes on. A change of days keeps the same start. */
const sinceOf = (isOn: boolean, turningOn: boolean, since: PgColumn) =>
  isOn && !turningOn ? sql`coalesce(${since}, now())` : startOf(isOn);

async function write(
  tx: Transaction,
  organisationId: string,
  to: ReminderSettings,
  turningOn: boolean,
) {
  const { managers, completions, ...settings } = to;
  const columns = dueReminderSettings;
  await tx
    .insert(dueReminderSettings)
    .values({
      ...{ organisationId, ...settings },
      managersSince: startOf(managers),
      completionsSince: startOf(completions),
    })
    .onConflictDoUpdate({
      target: dueReminderSettings.organisationId,
      set: {
        ...settings,
        managersSince: sinceOf(managers, turningOn, columns.managersSince),
        completionsSince: sinceOf(completions, turningOn, columns.completionsSince),
        // After a backup was put back it is tomorrow, and stays that.
        ...(turningOn && { lookedAt: sql`greatest(${dueReminderSettings.lookedAt}, now())` }),
      },
    });
  if (!to.enabled) {
    // The mail server may accept it. Keep the row so it counts toward today's limit.
    await dropWaiting(tx, organisationId, COURSE_DUE, { keepSending: true });
  }
  if (!to.enabled || !managers) {
    await dropWaiting(tx, organisationId, TEAM_LATE);
  }
  if (!to.enabled || !completions) {
    await dropWaiting(tx, organisationId, TEAM_FINISHED);
  }
}

const isSame = (one: ReminderSettings, other: ReminderSettings): boolean =>
  JSON.stringify(inOrder(one)) === JSON.stringify(inOrder(other));

/**
 * What stands, held to the end. A look at who has to be reminded holds the row too, so nothing is
 * added after this. A company without a row gets one, or two first changes would not see each other.
 */
async function holdSettings(tx: Transaction, organisationId: string): Promise<ReminderSettings> {
  const held = () => settingsOf(tx, organisationId).for('no key update');
  const [saved] = await held();
  if (saved) {
    return saved;
  }
  const { enabled, daysBefore, daysAfter } = AT_FIRST;
  await tx
    .insert(dueReminderSettings)
    .values({ organisationId, enabled, daysBefore, daysAfter })
    .onConflictDoNothing();
  return (await held())[0] ?? AT_FIRST;
}

interface Wanted {
  to: ReminderSettings;
  /** What the admin saw. Left out, the change is made whatever stands. */
  was?: ReminderSettings;
}

/**
 * Saving what is there already changes and records nothing. Turned on, the reminders begin with
 * those of today. Turned off, what still waits is gone. Whoever saw other settings than those that
 * stand changes nothing: a page opened earlier would turn on again what a colleague turned off.
 */
export function saveReminderSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: Wanted,
  check?: (before: ReminderSettings) => void,
): Promise<'saved' | 'not_allowed' | 'changed_meanwhile'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    const before = await holdSettings(tx, organisationId);
    const to = inOrder(wanted.to);
    if (isSame(before, to)) {
      return 'saved';
    }
    if (wanted.was && !isSame(before, wanted.was)) {
      return 'changed_meanwhile';
    }
    check?.(before);
    await write(tx, organisationId, to, !before.enabled && to.enabled);
    await recordAudit(tx, actor, {
      action: 'reminders.changed',
      targetId: organisationId,
      details: {
        reminders: to.enabled ? 'on' : 'off',
        managerEmails: to.managers ? 'on' : 'off',
        completionEmails: to.completions ? 'on' : 'off',
        daysBefore: to.daysBefore.map(String),
        daysAfter: to.daysAfter.map(String),
      },
    });
    return 'saved';
  });
}
