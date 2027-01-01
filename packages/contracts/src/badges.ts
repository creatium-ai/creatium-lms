import { z } from 'zod';
import { Brand, PictureVersion } from './brand.js';
import { NO_CONTROL, oneLine } from './courses/course.js';
import { ListTotal } from './list-total.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const BADGE_LIMITS = {
  /** Badges one company can have. */
  badges: 100,
  name: 80,
  about: 500,
  pageSize: 50,
  maxPageSize: 100,
  cursor: 512,
} as const;

const Id = z.guid().toLowerCase();
const Count = z.int().nonnegative();
const Time = z.iso.datetime({ offset: true });

const words = (max: number, missing: string) =>
  z
    .string()
    .trim()
    .min(1, missing)
    .max(max)
    .refine(oneLine, NO_CONTROL)
    .refine(wholeCharacters, NO_HALF_CHARACTER)
    .refine(canBeSeen, NOT_SEEN);

/** The plain shapes. A badge is drawn in the colors of the company. */
export const BadgeShape = z.enum(['round', 'shield', 'hexagon', 'star']);
export type BadgeShape = z.infer<typeof BadgeShape>;

/** The largest picture kept, which is ten times what one needs. A multiple of three, for base64. */
export const BADGE_PICTURE_MAX_BYTES = 192 * 1024;
export const BADGE_PICTURE_MAX_EDGE = 512;
export const BADGE_PICTURE_TYPES = ['image/png', 'image/jpeg'] as const;

/** A picture of the company's own, shown in place of the shape. `data` is the file in base64. */
export const BadgePictureBody = z.strictObject({
  contentType: z.enum(BADGE_PICTURE_TYPES),
  data: z
    .base64()
    .min(1)
    .max((BADGE_PICTURE_MAX_BYTES / 3) * 4),
});
export type BadgePictureBody = z.infer<typeof BadgePictureBody>;
export const BadgePictureParams = z.object({ version: z.uuid().toLowerCase() });

/** What gives it: an admin only, or also a course or a learning path that is finished. */
export const BadgeGoal = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('hand') }),
  z.strictObject({ kind: z.literal('course'), id: Id }),
  z.strictObject({ kind: z.literal('path'), id: Id }),
]);
export type BadgeGoal = z.infer<typeof BadgeGoal>;

const Given = {
  name: words(BADGE_LIMITS.name, 'Give it a name'),
  /** What somebody did to have it. */
  about: words(BADGE_LIMITS.about, 'Say what it is for'),
  shape: BadgeShape,
  /** Left out: it stays as it is. Null: none, so the shape is drawn. */
  picture: BadgePictureBody.nullable().optional(),
  goal: BadgeGoal,
};

export const NewBadgeBody = z.strictObject({
  ...Given,
  /** Send the same one again after a lost answer, and the answer is the badge already made. */
  key: Id,
});
export type NewBadgeBody = z.infer<typeof NewBadgeBody>;

export const BadgeChangesBody = z.strictObject({
  ...Given,
  /** False: nobody gets it any more. Whoever has it keeps it. */
  active: z.boolean(),
  /** What the sender saw. Refused (409) when it is another by now. */
  revision: Count,
});
export type BadgeChangesBody = z.infer<typeof BadgeChangesBody>;

/** The badge its sender saw. Refused (409) when it is another by now. */
export const BadgeSeen = z.strictObject({
  revision: z
    .string()
    .regex(/^\d{1,9}$/, 'A whole number')
    .transform(Number),
});

export const BadgeParams = z.object({ id: Id });
export const BadgePersonParams = z.object({ id: Id, userId: Id });

const Finished = {
  id: z.guid(),
  /** Null for a course that was deleted. */ title: z.string().nullable(),
};

/** `version` is new each time the picture changes. Null: the shape is drawn. */
const picture = PictureVersion.nullable().optional();

export const Badge = z.object({
  id: z.guid(),
  name: z.string(),
  about: z.string(),
  shape: BadgeShape,
  picture,
  goal: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('hand') }),
    z.object({ kind: z.literal('course'), ...Finished }),
    z.object({ kind: z.literal('path'), ...Finished }),
  ]),
  active: z.boolean(),
  revision: Count,
  /** How many people have it now. */
  people: Count,
});
export type Badge = z.infer<typeof Badge>;

export const Badges = z.object({ items: z.array(Badge) });
export type Badges = z.infer<typeof Badges>;

export const BadgePeopleQuery = z.strictObject({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(BADGE_LIMITS.maxPageSize)
    .default(BADGE_LIMITS.pageSize),
  cursor: z.string().min(1).max(BADGE_LIMITS.cursor).optional(),
});
export type BadgePeopleQuery = z.infer<typeof BadgePeopleQuery>;

export const BadgePerson = z.object({
  id: z.guid(),
  name: z.string().nullable(),
  email: z.string(),
  givenAt: Time,
  /** False when a course or a learning path gave it. */
  byHand: z.boolean(),
});
export type BadgePerson = z.infer<typeof BadgePerson>;

export const BadgePeople = z.object({
  items: z.array(BadgePerson),
  nextCursor: z.string().nullable(),
  total: ListTotal,
});
export type BadgePeople = z.infer<typeof BadgePeople>;

/** One badge the caller has. `id` is that of this one being given, not of the badge. */
export const MyBadge = z.object({
  id: z.guid(),
  name: z.string(),
  about: z.string(),
  shape: BadgeShape,
  picture,
  givenAt: Time,
  /** The course or the learning path that gave it. Null: an admin did. */
  earnedBy: z.guid().nullable().optional(),
  /** The secret part of the address of its public page. Null: it has none. */
  pageKey: z.string().nullable().optional(),
});
export type MyBadge = z.infer<typeof MyBadge>;

export const MyBadges = z.object({ items: z.array(MyBadge) });
export type MyBadges = z.infer<typeof MyBadges>;

/** 32 random bytes, as they stand in the address of a public page. */
export const BadgePageKey = z.string().regex(/^[\w-]{43}$/);
/** The page is on, and this is the secret part of its address. */
export const BadgePage = z.object({ pageKey: BadgePageKey });
export type BadgePage = z.infer<typeof BadgePage>;

/** All that the public page of a badge says. Anyone who has its address reads it. */
export const PublicBadge = z.object({
  name: z.string(),
  about: z.string(),
  shape: BadgeShape,
  picture,
  /** The real name of whoever has it. */
  person: z.string(),
  /** Null until somebody has named the company. */
  company: z.string().nullable(),
  givenOn: z.iso.date(),
  ...Brand.pick({ look: true, logo: true }).shape,
});
export type PublicBadge = z.infer<typeof PublicBadge>;
