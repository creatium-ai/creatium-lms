import { and, eq, isNull } from 'drizzle-orm';
import { type BrandRow } from './brand.js';
import { brandIcons, brandLogos, brandLooks, organisations, signInPictures } from './schema.js';
import { type Database } from './sign-in.js';

export interface OrganisationBySlug extends Pick<
  BrandRow,
  'name' | 'look' | 'logo' | 'icon' | 'signIn'
> {
  id: string;
  language: string | null;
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
      language: organisations.language,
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
