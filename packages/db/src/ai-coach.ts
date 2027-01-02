import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { holdCompanyStorage } from './company-storage.js';
import { type AiCoachField } from './audit-ai-coach.js';
import { recordAudit, type AuditActor, type Transaction } from './audit.js';
import { type BrandPictureRow, type NewBrandPicture } from './brand.js';
import { aiCoaches } from './schema.js';
import { requireSeen } from './seen-name.js';
import { type Database } from './sign-in.js';

export type AiCoachValues = Pick<
  typeof aiCoaches.$inferSelect,
  'isOn' | 'remembers' | 'name' | 'url'
>;
export interface AiCoachRow extends AiCoachValues {
  picture: { version: string } | null;
}

/** One that nobody changed yet. */
const UNCHANGED: AiCoachRow = { isOn: true, remembers: true, name: null, url: null, picture: null };

/** The organisation's coach, without the bytes of its picture. */
export async function findAiCoach(db: Database, organisationId: string): Promise<AiCoachRow> {
  const [row] = await db
    .select({
      isOn: aiCoaches.isOn,
      remembers: aiCoaches.remembers,
      name: aiCoaches.name,
      url: aiCoaches.url,
      version: aiCoaches.pictureVersion,
    })
    .from(aiCoaches)
    .where(eq(aiCoaches.organisationId, organisationId));
  if (!row) {
    return UNCHANGED;
  }
  const { version, ...values } = row;
  return { ...values, picture: version === null ? null : { version } };
}

export async function findAiCoachPicture(
  db: Database,
  organisationId: string,
): Promise<BrandPictureRow | undefined> {
  const [row] = await db
    .select({
      version: aiCoaches.pictureVersion,
      contentType: aiCoaches.pictureType,
      bytes: aiCoaches.pictureBytes,
    })
    .from(aiCoaches)
    .where(eq(aiCoaches.organisationId, organisationId));
  const { version = null, contentType = null, bytes = null } = row ?? {};
  return version === null || contentType === null || bytes === null
    ? undefined
    : { version, contentType, bytes };
}

/** The row, made or held, so two admins who save at once follow one another. */
async function holdCoach(tx: Transaction, organisationId: string) {
  const [row] = await tx
    .insert(aiCoaches)
    .values({ organisationId })
    .onConflictDoUpdate({
      target: aiCoaches.organisationId,
      set: { organisationId: sql`excluded.organisation_id` },
    })
    .returning({
      isOn: aiCoaches.isOn,
      remembers: aiCoaches.remembers,
      name: aiCoaches.name,
      url: aiCoaches.url,
      pictureVersion: aiCoaches.pictureVersion,
    });
  if (!row) {
    throw new Error('the coach of the organisation was neither made nor found');
  }
  return row;
}

type Change = Partial<typeof aiCoaches.$inferInsert>;

async function write(
  tx: Transaction,
  actor: AuditActor,
  change: Change,
  changed: AiCoachField[],
): Promise<void> {
  const { organisationId } = actor;
  await tx
    .update(aiCoaches)
    .set({ ...change, updatedAt: sql`now()` })
    .where(eq(aiCoaches.organisationId, organisationId));
  await recordAudit(tx, actor, {
    action: 'ai_coach.changed',
    targetId: organisationId,
    details: { changed },
  });
}

/** What the audit log calls each of them. */
const FIELDS = [
  ['isOn', 'coachOn'],
  ['remembers', 'coachMemory'],
  ['name', 'coachName'],
  ['url', 'coachLink'],
] as const;

// Older clients neither saw nor edited the memory switch.
type CoachEdit = Omit<AiCoachValues, 'remembers'> & { remembers?: boolean };

const differing = (one: AiCoachValues, other: CoachEdit) =>
  FIELDS.filter(([field]) => other[field] !== undefined && one[field] !== other[field]);

export type AiCoachSaved =
  | { status: 'saved' }
  /** Someone else changed these since the admin saw them, so nothing was saved. */
  | { status: 'changed_meanwhile'; fields: (keyof AiCoachValues)[] };

/**
 * Sets everything but the picture. Saving what is there already changes and records nothing, also
 * when it is no longer what `was` there: the same save may have been made before.
 */
export function saveAiCoach(
  db: Database,
  actor: AuditActor,
  values: CoachEdit,
  was?: CoachEdit,
): Promise<AiCoachSaved> {
  return db.transaction(async (tx) => {
    const now = await holdCoach(tx, actor.organisationId);
    const changed = differing(now, values);
    if (changed.length === 0) {
      return { status: 'saved' };
    }
    const theirs = differing(now, was ?? now);
    if (theirs.length > 0) {
      return { status: 'changed_meanwhile', fields: theirs.map(([field]) => field) };
    }
    requireSeen('name', values.name, now.name);
    await write(
      tx,
      actor,
      values,
      changed.map(([, said]) => said),
    );
    return { status: 'saved' };
  });
}

export type AiCoachPictureSaved = {
  /** `changed_meanwhile`: someone else changed it since the admin saw it, so nothing was saved. */
  status: 'saved' | 'changed_meanwhile';
};

/** Whether that very picture is there already: the same save may have been made before. */
async function isInUse(
  tx: Transaction,
  organisationId: string,
  { contentType, bytes }: NewBrandPicture,
): Promise<boolean> {
  const now = await findAiCoachPicture(tx, organisationId);
  return now?.contentType === contentType && now.bytes.equals(bytes);
}

const pictureColumns = (picture: NewBrandPicture | null): Change => ({
  pictureVersion: picture && randomUUID(),
  pictureType: picture && picture.contentType,
  pictureBytes: picture && picture.bytes,
});

/**
 * Sets or replaces the picture, under a new version; null goes back to the install's. `seen` is the
 * version that the admin saw, null for none: left out, it is saved over anything.
 */
export async function saveAiCoachPicture(
  db: Database,
  actor: AuditActor,
  picture: NewBrandPicture | null,
  seen?: string | null,
): Promise<AiCoachPictureSaved> {
  return db.transaction(async (tx) => {
    if (picture) {
      await holdCompanyStorage(tx, actor.organisationId, picture.bytes.length, 'coach');
    }
    const now = await holdCoach(tx, actor.organisationId);
    if (picture === null && now.pictureVersion === null) {
      return { status: 'saved' };
    }
    if (seen !== undefined && now.pictureVersion !== seen) {
      const isDone = picture !== null && (await isInUse(tx, actor.organisationId, picture));
      return { status: isDone ? 'saved' : 'changed_meanwhile' };
    }
    await write(tx, actor, pictureColumns(picture), ['coachPicture']);
    return { status: 'saved' };
  });
}
