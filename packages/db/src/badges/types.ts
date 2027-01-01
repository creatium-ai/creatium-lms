import { type GroupListPosition } from '../groups/types.js';
import { type badgePictures } from '../schema/badge-pictures.js';
import { type BadgeShape } from '../schema/badges.js';

/** What gives a badge: an admin only, or also a course or a learning path that is finished. */
export type BadgeGoal = { kind: 'hand' } | { kind: 'course' | 'path'; id: string };

/** The same, with the name it has now. Null for a course that was deleted. */
export type NamedBadgeGoal =
  { kind: 'hand' } | { kind: 'course' | 'path'; id: string; title: string | null };

type Picture = typeof badgePictures.$inferSelect;
export type BadgePictureRow = Pick<Picture, 'version' | 'contentType' | 'bytes'>;
export type NewBadgePicture = Pick<Picture, 'contentType' | 'bytes'>;
/** Of the picture the company uploaded. Null: the badge is drawn in its shape. */
export type PictureVersion = Pick<Picture, 'version'> | null;

export interface NewBadge {
  name: string;
  about: string;
  shape: BadgeShape;
  /** Left out: as it is. Null: none of its own. */
  picture?: NewBadgePicture | null;
  goal: BadgeGoal;
}

export interface BadgeChanges extends NewBadge {
  active: boolean;
  revision: number;
}

export interface BadgeRow extends Omit<BadgeChanges, 'goal' | 'picture'> {
  id: string;
  picture: PictureVersion;
  goal: NamedBadgeGoal;
  /** How many people have it now. */
  people: number;
}

/**
 * `changed`: somebody else changed it meanwhile. `no_goal`: no such course or path. `given`: it was
 * given to somebody, so it is not deleted. `inactive`: nobody gets it any more.
 */
export type BadgeRefusal =
  | 'not_allowed'
  | 'not_found'
  | 'too_many'
  | 'made_otherwise'
  | 'changed'
  | 'no_goal'
  | 'given'
  | 'inactive'
  | 'no_person'
  | 'busy';

export interface BadgeRefused {
  ok: false;
  refused: BadgeRefusal;
}
export type BadgeOutcome = { ok: true; badge: BadgeRow } | BadgeRefused;

export interface BadgePersonRow {
  id: string;
  name: string | null;
  email: string;
  givenAt: Date;
  /** False when a course or a path gave it. */
  byHand: boolean;
}

export interface BadgePeoplePage {
  people: BadgePersonRow[];
  next: GroupListPosition | null;
}

export interface MyBadgeRow {
  id: string;
  name: string;
  about: string;
  shape: BadgeShape;
  picture: PictureVersion;
  givenAt: Date;
  /** The course or the path that gave it. Null: an admin did. */
  earnedBy: string | null;
  /** The secret part of the address of its public page. Null: it has none. */
  pageKey: string | null;
}

/** What the public page of a badge says. */
export interface BadgePageRow {
  organisationId: string;
  name: string;
  about: string;
  shape: BadgeShape;
  picture: PictureVersion;
  /** The real name of whoever has it, and never an email address. */
  person: string;
  givenAt: Date;
}
