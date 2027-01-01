import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { badgePictures } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type BadgePictureRow, type NewBadgePicture } from './types.js';

const p = badgePictures;

interface Of {
  organisationId: string;
  badgeId: string;
}
const ofBadge = ({ organisationId, badgeId }: Of) =>
  and(eq(p.badgeId, badgeId), eq(p.organisationId, organisationId));

/** Whether a save gives the badge another picture. Undefined: it says nothing of the picture. */
export async function isNewPicture(
  tx: Transaction,
  of: Of,
  given: NewBadgePicture | null | undefined,
): Promise<boolean> {
  if (given === undefined) {
    return false;
  }
  const [now] = await tx
    .select({ contentType: p.contentType, bytes: p.bytes })
    .from(p)
    .where(ofBadge(of));
  if (!now || given === null) {
    return Boolean(now) !== Boolean(given);
  }
  return now.contentType !== given.contentType || !now.bytes.equals(given.bytes);
}

/** Sets or replaces the picture, under a new version. Null: the badge is drawn in its shape. */
export async function setPicture(
  tx: Transaction,
  of: Of,
  picture: NewBadgePicture | null,
): Promise<void> {
  if (picture === null) {
    await tx.delete(p).where(ofBadge(of));
    return;
  }
  const { organisationId, badgeId } = of;
  await holdCompanyStorage(tx, organisationId, picture.bytes.length, { badgeId });
  const row = { ...picture, version: randomUUID() };
  await tx
    .insert(p)
    .values({ ...of, ...row })
    .onConflictDoUpdate({ target: p.badgeId, set: { ...row, updatedAt: sql`now()` } });
}

/** One picture of this company. One that was replaced is not there any more. */
export async function findBadgePicture(
  db: Database,
  organisationId: string,
  version: string,
): Promise<BadgePictureRow | undefined> {
  const [row] = await db
    .select({ version: p.version, contentType: p.contentType, bytes: p.bytes })
    .from(p)
    .where(and(eq(p.organisationId, organisationId), eq(p.version, version)));
  return row;
}
