import { randomUUID } from 'node:crypto';
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { holdCompanyStorage } from './company-storage.js';
import { recordAudit, type AuditActor } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { companyShown } from './desktop-app.js';
import {
  adminHomePictures,
  brandIcons,
  brandLogos,
  brandLooks,
  learnerBackgrounds,
  organisations,
  signInPictures,
} from './schema.js';
import { type Database } from './sign-in.js';

/** The organisation's pictures. */
const PICTURES = {
  logo: { table: brandLogos, changed: 'brand.logo_changed', removed: 'brand.logo_removed' },
  icon: { table: brandIcons, changed: 'brand.icon_changed', removed: 'brand.icon_removed' },
  background: {
    table: learnerBackgrounds,
    changed: 'brand.background_changed',
    removed: 'brand.background_removed',
  },
  signIn: {
    table: signInPictures,
    changed: 'brand.sign_in_picture_changed',
    removed: 'brand.sign_in_picture_removed',
  },
  adminHome: {
    table: adminHomePictures,
    changed: 'brand.admin_home_picture_changed',
    removed: 'brand.admin_home_picture_removed',
  },
} as const;
export type BrandPictureKind = keyof typeof PICTURES;

export type BrandPictureRow = Pick<
  typeof brandLogos.$inferSelect,
  'version' | 'contentType' | 'bytes'
>;
export type NewBrandPicture = Pick<BrandPictureRow, 'contentType' | 'bytes'>;
export type BrandLookRow = Pick<typeof brandLooks.$inferSelect, 'mainColor' | 'accentColor'>;

export type LearnerThemeRow = (typeof organisations.$inferSelect)['learnerTheme'];

/** Null: the organisation has none of its own. */
export type BrandRow = {
  name: string;
  look: BrandLookRow | null;
  desktopApp?: true;
  theme: LearnerThemeRow;
} & Record<BrandPictureKind, { version: string } | null>;

export interface OrganisationBySlug extends Pick<
  BrandRow,
  'name' | 'look' | 'logo' | 'icon' | 'signIn'
> {
  id: string;
}

/** The sign-in details and the internal id needed to read its pictures. */
export async function findOrganisationBySlug(
  db: Database,
  slug: string,
): Promise<OrganisationBySlug | undefined> {
  const [row] = await db
    .select({
      id: organisations.id,
      name: organisations.name,
      look: { mainColor: brandLooks.mainColor, accentColor: brandLooks.accentColor },
      logo: { version: brandLogos.version },
      icon: { version: brandIcons.version },
      signIn: { version: signInPictures.version },
    })
    .from(organisations)
    .leftJoin(brandLooks, eq(brandLooks.organisationId, organisations.id))
    .leftJoin(brandIcons, eq(brandIcons.organisationId, organisations.id))
    .leftJoin(brandLogos, eq(brandLogos.organisationId, organisations.id))
    .leftJoin(signInPictures, eq(signInPictures.organisationId, organisations.id))
    .where(and(eq(organisations.slug, slug), isNull(organisations.closedAt)));
  return row;
}

async function versionOf(db: Database, org: string, kind: BrandPictureKind) {
  const { table } = PICTURES[kind];
  const [row] = await db
    .select({ version: table.version })
    .from(table)
    .where(eq(table.organisationId, org));
  return row ?? null;
}

/** How the organisation looks, without the bytes of its pictures. */
export async function findBrand(db: Database, organisationId: string): Promise<BrandRow> {
  const [[look], company, logo, icon, background, signIn, adminHome] = await Promise.all([
    db
      .select({ mainColor: brandLooks.mainColor, accentColor: brandLooks.accentColor })
      .from(brandLooks)
      .where(eq(brandLooks.organisationId, organisationId)),
    companyShown(db, organisationId),
    versionOf(db, organisationId, 'logo'),
    versionOf(db, organisationId, 'icon'),
    versionOf(db, organisationId, 'background'),
    versionOf(db, organisationId, 'signIn'),
    versionOf(db, organisationId, 'adminHome'),
  ]);
  return { ...company, look: look ?? null, logo, icon, background, signIn, adminHome };
}

export async function findBrandPicture(
  db: Database,
  organisationId: string,
  kind: BrandPictureKind,
): Promise<BrandPictureRow | undefined> {
  const { table } = PICTURES[kind];
  const [row] = await db
    .select({ version: table.version, contentType: table.contentType, bytes: table.bytes })
    .from(table)
    .where(eq(table.organisationId, organisationId));
  return row;
}

/** Null resets the picture. False means the icon changed since it was displayed. */
export async function saveBrandPicture(
  db: Database,
  actor: AuditActor,
  kind: BrandPictureKind,
  picture: NewBrandPicture | null,
  expectedVersion?: string,
): Promise<boolean> {
  const { organisationId } = actor;
  const { table, changed, removed } = PICTURES[kind];
  return db.transaction(async (tx) => {
    // Serialize even the first upload, when there is no icon row to lock.
    if (kind === 'icon') {
      await holdOpenCompany(tx, organisationId, 'no key update');
      if (((await versionOf(tx, organisationId, kind))?.version ?? 'none') !== expectedVersion) {
        return false;
      }
    }
    if (picture) {
      await holdCompanyStorage(tx, organisationId, picture.bytes.length, kind);
      const row = { ...picture, version: randomUUID() };
      await tx
        .insert(table)
        .values({ organisationId, ...row })
        .onConflictDoUpdate({
          target: table.organisationId,
          set: { ...row, updatedAt: sql`now()` },
        });
    } else {
      const [gone] = await tx
        .delete(table)
        .where(eq(table.organisationId, organisationId))
        .returning({ version: table.version });
      if (!gone) {
        return true;
      }
    }
    const action = picture ? changed : removed;
    await recordAudit(tx, actor, { action, targetId: organisationId, details: {} });
    return true;
  });
}

/** Goes back to having none. Nothing is recorded when there was none to remove. */
export function removeBrandPicture(
  db: Database,
  actor: AuditActor,
  kind: BrandPictureKind,
  expectedVersion?: string,
): Promise<boolean> {
  return saveBrandPicture(db, actor, kind, null, expectedVersion);
}

export async function saveBrandLook(
  db: Database,
  actor: AuditActor,
  look: Partial<BrandLookRow>,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    const [changed] = await tx
      .insert(brandLooks)
      // Defaults apply only on insert. On conflict Postgres updates just the submitted columns.
      .values({ organisationId, mainColor: '#10515A', accentColor: '#D9A73E', ...look })
      .onConflictDoUpdate({
        target: brandLooks.organisationId,
        set: { ...look, updatedAt: sql`now()` },
        setWhere:
          or(
            look.mainColor === undefined ? undefined : ne(brandLooks.mainColor, look.mainColor),
            look.accentColor === undefined
              ? undefined
              : ne(brandLooks.accentColor, look.accentColor),
          ) ?? sql`false`,
      })
      .returning({ id: brandLooks.organisationId });
    if (!changed) {
      return;
    }
    await recordAudit(tx, actor, {
      action: 'brand.look_changed',
      targetId: organisationId,
      details: {},
    });
  });
}

/** Sets the one theme every learner of the organization sees; null for the default. */
export async function saveLearnerTheme(
  db: Database,
  actor: AuditActor,
  theme: LearnerThemeRow,
): Promise<void> {
  const { organisationId } = actor;
  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(organisations)
      .set({ learnerTheme: theme })
      .where(
        and(
          eq(organisations.id, organisationId),
          sql`${organisations.learnerTheme} is distinct from ${theme}`,
        ),
      )
      .returning({ id: organisations.id });
    if (!changed) {
      return;
    }
    await recordAudit(tx, actor, {
      action: 'brand.theme_changed',
      targetId: organisationId,
      details: {},
    });
  });
}
