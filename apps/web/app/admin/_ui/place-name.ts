import type { AuditParty } from '@open-lms/contracts';

/** Where a change to a person was made, or what a course is a copy of, by name. Never empty, and never an id. */
export function placeName(
  type: 'course' | 'group' | 'badge',
  place: AuditParty | undefined,
): string {
  const deleted = place?.status === 'deleted';
  if (place?.name) {
    return deleted ? `${place.name} (deleted since)` : place.name;
  }
  return deleted ? `a deleted ${type}` : `a ${type}`;
}

/** What follows a person in a line about their enrollment. */
export const inCourse = (_role: string, place: AuditParty | undefined): string =>
  `in ${placeName('course', place)}`;

/** The group a person was put in or taken out of. A group's name does not show that it is one. */
export const groupPhrase = (place: AuditParty | undefined): string =>
  place?.name ? `the group ${placeName('group', place)}` : placeName('group', place);

/** The badge a person was given. Its name does not show that it is one. */
export const badgePhrase = (place: AuditParty | undefined): string =>
  place?.name ? `the badge ${placeName('badge', place)}` : placeName('badge', place);
