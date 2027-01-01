import { type Deleted, deleted } from './audit-names.js';
import { fieldsOf, id } from './audit-roles.js';

const PARTS = ['name', 'about', 'shape', 'active', 'goal'] as const;
export type BadgePart = (typeof PARTS)[number];
type OfBadge = { badgeId: string };

/** What an admin did with badges. One that a course or a path gave is kept with the badge. */
export interface BadgesAudit {
  'badge.created': Record<string, never>;
  'badge.changed': { changed: BadgePart[] };
  'badge.deleted': Deleted;
  'badge.given': OfBadge;
  'badge.taken_back': OfBadge;
}

const ofBadge = ({ badgeId }: OfBadge): OfBadge => ({ badgeId: id(badgeId) });

export const BADGES_DETAILS = {
  'badge.created': (): Record<string, never> => ({}),
  'badge.changed': fieldsOf(PARTS),
  'badge.deleted': deleted,
  'badge.given': ofBadge,
  'badge.taken_back': ofBadge,
};

export const BADGES_TARGETS = {
  'badge.created': 'badge',
  'badge.changed': 'badge',
  'badge.deleted': 'badge',
  // About the person, so the log can be filtered by them: the badge is in the details.
  'badge.given': 'person',
  'badge.taken_back': 'person',
} as const;
