import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { badgeAwards, badgePictures, badges } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type MyBadgeRow } from './types.js';

/** The badges this person has, the newest first. Both ids come from who is signed in. */
export const listMyBadges = (
  db: Database,
  { organisationId, userId }: { organisationId: string; userId: string },
): Promise<MyBadgeRow[]> =>
  db
    .select({
      id: badgeAwards.id,
      name: badges.name,
      about: badges.about,
      shape: badges.shape,
      picture: { version: badgePictures.version },
      givenAt: badgeAwards.givenAt,
      earnedBy: badgeAwards.earnedBy,
      pageKey: badgeAwards.pageKey,
    })
    .from(badgeAwards)
    .innerJoin(
      badges,
      and(eq(badges.id, badgeAwards.badgeId), eq(badges.organisationId, organisationId)),
    )
    .leftJoin(
      badgePictures,
      and(eq(badgePictures.badgeId, badges.id), eq(badgePictures.organisationId, organisationId)),
    )
    .where(
      and(
        eq(badgeAwards.organisationId, organisationId),
        eq(badgeAwards.userId, userId),
        isNull(badgeAwards.takenBackAt),
      ),
    )
    .orderBy(desc(badgeAwards.givenAt), asc(badgeAwards.id));
