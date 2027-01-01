import type { AuditParty } from '@open-lms/contracts';
import { placeName } from '../../../../_ui/place-name';

type Place = readonly [said: string, type: 'course' | 'group' | 'badge'];

/** The details that hold the id of another thing, which the record gives by its name. */
const PLACES: Readonly<Record<string, Place>> = {
  courseId: ['Course', 'course'],
  copiedFrom: ['Copied from', 'course'],
  groupId: ['Group', 'group'],
  badgeId: ['Badge', 'badge'],
};

/** The line for such a detail. None for every other. */
export function placeLine(key: string, within: AuditParty | undefined): string | undefined {
  const place = Object.hasOwn(PLACES, key) ? PLACES[key] : undefined;
  return place && `${place[0]}: ${placeName(place[1], within)}`;
}
