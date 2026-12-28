import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from '../audit.js';
import { holdOpenCompany, openOrganisation } from '../company-access.js';
import { holdCompanyStorage, localCompanyFonts } from '../company-storage.js';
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

export async function saveBrandFont(db: Database, actor: AuditActor, upload: Upload) {
  if (!localCompanyFonts()) {
    throw new Error('Company font storage is not enabled.');
  }
  const { organisationId } = actor;
  const version = randomUUID();
  const { bytes, slot, contentType } = upload;
  return db.transaction(async (tx) => {
    await holdCompanyStorage(tx, organisationId, bytes.length, { fontSlot: slot });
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
