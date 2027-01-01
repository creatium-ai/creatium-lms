import { isDeepStrictEqual } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type PersonField, type Transaction } from '../audit.js';
import { CompanyLimitError } from '../company-limits.js';
import { lockedPeopleCapacity } from './capacity.js';
import { type OwnValueGiven } from '../own-fields/value.js';
import { ownValuesRefusal } from '../own-fields/values-write.js';
import { expireLiveInvite } from '../invites/end.js';
import { FROM_OTHER_LMS } from '../lti/from-other-lms.js';
import { movedFields } from '../moved-since.js';
import * as schema from '../schema.js';
import { requireSeen } from '../seen-name.js';
import { type Database } from '../sign-in.js';
import { changePerson, openScene, refused, type AccountScene, type Step } from './change.js';
import { withOwnValues } from './own-values-step.js';
import { type ScimAttributes } from './scim-read.js';
import { toRecord } from './read.js';
import { withWork, workRefusal, type WorkGiven } from './work-write.js';
import { type Outcome, type PeopleActor, type PeoplePolicy, type Refusal } from './types.js';

const { users } = schema;

export interface NewPerson {
  email: string;
  displayName: string | null;
}

export function createPerson(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  given: NewPerson,
): Promise<Outcome> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return refused('not_allowed');
    }
    const row = await insertPerson(tx, actor, given);
    if (!row) {
      return refused('email_taken');
    }
    return { ok: true, person: toRecord(row, []) };
  });
}

export async function insertPerson(
  tx: Transaction,
  actor: AuditActor,
  given: NewPerson | ScimAttributes,
) {
  const sync =
    'userName' in given
      ? {
          source: 'scim',
          sourceId: given.externalId,
          scimUserName: given.userName,
          scimName: given.name,
        }
      : {};
  // Inactive SCIM resources are deactivated within this same transaction.
  const active = !('active' in given) || given.active;
  const room = await lockedPeopleCapacity(tx, actor.organisationId, active);
  const [row] = await tx
    .insert(users)
    .values({
      organisationId: actor.organisationId,
      email: sql`lower(${given.email})`,
      displayName: given.displayName,
      ...sync,
    })
    .onConflictDoNothing()
    .returning();
  // A contact already here gets their normal result, including resending a waiting invite.
  if (row && room?.remaining === 0) {
    throw new CompanyLimitError('people', room.limit);
  }
  if (row) {
    await recordAudit(tx, actor, {
      action: 'person.created',
      targetId: row.id,
      details: {},
    });
  }
  return row;
}

export interface PersonChanges extends WorkGiven {
  displayName?: string | null;
  email?: string;
  /** Values of the company's own fields. */
  ownFields?: readonly OwnValueGiven[];
  /** What the sender saw. What is left out is written whatever is there. */
  was?: WorkGiven & {
    email?: string;
    displayName?: string | null;
    ownFields?: readonly OwnValueGiven[];
  };
}

function canLink(row: typeof users.$inferSelect) {
  return row.source === 'scim' || (row.source === 'manual' && row.sourceId === null);
}

function directoryChanges(
  row: typeof users.$inferSelect,
  given: ScimAttributes,
  changed: PersonField[],
) {
  const updates: Partial<typeof users.$inferInsert> = {};
  if (
    given.userName !== (row.scimUserName ?? row.email) ||
    (!row.scimUserName && given.email !== row.email)
  ) {
    updates.scimUserName = given.userName;
    changed.push('userName');
  }
  if (!isDeepStrictEqual(given.name, row.scimName)) {
    updates.scimName = given.name;
    changed.push('name');
  }
  if (given.externalId !== (row.source === 'scim' ? row.sourceId : null)) {
    // Do not replace a connector's identity with one from a different directory.
    if (!canLink(row)) {
      return 'not_allowed';
    }
    updates.source = 'scim';
    updates.sourceId = given.externalId;
    changed.push('externalId');
  }
  return updates;
}

const changes = (asked: string | null | undefined, current: string | null): boolean =>
  asked !== undefined && asked !== current;

function nameMoved(row: typeof users.$inferSelect, given: PersonChanges): boolean {
  const displayName = given.was?.displayName;
  return displayName !== undefined && movedFields(row, given, { displayName }).length > 0;
}

function emailRefusal(row: typeof users.$inferSelect, given: PersonChanges): Refusal | undefined {
  if (row.externalId !== null || row.source === FROM_OTHER_LMS) {
    return 'email_fixed';
  }
  const email = row.email.toLowerCase();
  const { email: asked, was } = given;
  const seen = was?.email === undefined ? {} : { email: was.email };
  return movedFields({ email }, { email: asked }, seen).length > 0 ? 'email_moved' : undefined;
}

// The email decides who gets the account at first sign-in. After it the sign-in provider owns it.
export function editStep(given: PersonChanges | ScimAttributes): Step<AccountScene> {
  return async ({ tx }, { row }) => {
    requireSeen('displayName', given.displayName, row.displayName);
    const changed: PersonField[] = [];
    const email = given.email?.toLowerCase();
    if (changes(given.displayName, row.displayName)) {
      if (nameMoved(row, given)) {
        return 'name_moved';
      }
      changed.push('displayName');
    }
    if (changes(email, row.email)) {
      const refusal = emailRefusal(row, given);
      if (refusal) {
        return refusal;
      }
      changed.push('email');
    }
    const sync = 'userName' in given ? directoryChanges(row, given, changed) : {};
    if (sync === 'not_allowed') {
      return sync;
    }
    if (changed.length === 0) {
      return undefined;
    }
    await tx
      .update(users)
      .set({
        ...sync,
        displayName: given.displayName,
        email,
      })
      .where(eq(users.id, row.id));
    await expireLiveInvite(tx, row.id, changed);
    return { action: 'person.updated', targetId: row.id, details: { changed } };
  };
}

const UNIQUE_VIOLATION = '23505';

// The driver's error, or Drizzle's around it. Syncs also have a unique username and source id.
export function isUniqueViolation(err: unknown): boolean {
  const { code, cause } = (err ?? {}) as { code?: unknown; cause?: { code?: unknown } };
  return code === UNIQUE_VIOLATION || cause?.code === UNIQUE_VIOLATION;
}

export async function updatePerson(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  given: PersonChanges,
): Promise<Outcome> {
  try {
    const step = withWork(withOwnValues(editStep(given), given), given);
    return await changePerson(db, actor, policy, id, step);
  } catch (err) {
    const own = ownValuesRefusal(err);
    if (own) {
      return { ok: false, refused: own.reason, ownFields: own.fieldIds };
    }
    const work = workRefusal(err);
    if (work) {
      return refused(work);
    }
    if (isUniqueViolation(err)) {
      return refused('email_taken');
    }
    throw err;
  }
}
