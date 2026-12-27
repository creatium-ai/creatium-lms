import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdOpenCompany, openOrganisation } from '../company-access.js';
import { checkCompanyStorage } from '../company-storage.js';
import { type Database } from '../sign-in.js';
import { brandFonts as fonts } from './table.js';

export { FONT_LIMIT, FONT_TYPES } from './table.js';
type StoredFont = typeof fonts.$inferSelect;
type Upload = Pick<StoredFont, 'contentType' | 'bytes' | 'slot'>;
const one = (organisationId: string, slot: number) =>
  and(eq(fonts.organisationId, organisationId), eq(fonts.slot, slot));

export async function findBrandFont(db: Database, organisationId: string, slot: number) {
  const [font] = await db
    .select({ contentType: fonts.contentType, bytes: fonts.bytes, version: fonts.version })
    .from(fonts)
    .where(and(one(organisationId, slot), openOrganisation(fonts.organisationId)));
  return font;
}

/** Serialize the size check and the write. Count only the incoming version of a replaced file. */
async function reserve(tx: Transaction, organisationId: string, upload: Upload) {
  await holdOpenCompany(tx, organisationId, 'no key update');
  const sizes = await tx
    .select({ slot: fonts.slot, size: sql<number>`octet_length(${fonts.bytes})`.mapWith(Number) })
    .from(fonts)
    .where(eq(fonts.organisationId, organisationId));
  const previous = sizes.find(({ slot }) => slot === upload.slot)?.size ?? 0;
  if (upload.bytes.length > previous) {
    // This table is still isolated from the general storage sum until the migration lands.
    const total = sizes.reduce((sum, row) => sum + row.size, 0);
    await checkCompanyStorage(tx, organisationId, total - previous + upload.bytes.length);
  }
}

export async function saveBrandFont(db: Database, actor: AuditActor, upload: Upload) {
  const { organisationId } = actor;
  const version = randomUUID();
  const { bytes, slot, contentType } = upload;
  return db.transaction(async (tx) => {
    await reserve(tx, organisationId, upload);
    await tx
      .insert(fonts)
      .values({ organisationId, slot, bytes, contentType, version })
      .onConflictDoUpdate({
        target: [fonts.organisationId, fonts.slot],
        set: { bytes, contentType, version, updatedAt: sql`now()` },
      });
    await recordAudit(tx, actor, {
      action: 'brand.font_licensed',
      targetId: organisationId,
      details: { fontSlot: String(slot), fontVersion: version },
    });
    return { version };
  });
}

/** A stale tab cannot remove a replacement saved in the meantime. */
export async function removeBrandFont(
  db: Database,
  actor: AuditActor,
  slot: number,
  version: string,
) {
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, organisationId, 'no key update');
    const [gone] = await tx
      .delete(fonts)
      .where(and(one(organisationId, slot), eq(fonts.version, version)))
      .returning({ version: fonts.version });
    if (gone) {
      await recordAudit(tx, actor, {
        action: 'brand.font_removed',
        targetId: organisationId,
        details: { fontSlot: String(slot), fontVersion: version },
      });
    }
    return gone;
  });
}
