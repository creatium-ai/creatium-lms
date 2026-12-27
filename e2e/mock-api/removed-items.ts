// The lessons that were taken out of the mock API's courses: kept for 30 days.
import { REMOVED_ITEM_DAYS, type CourseItem, type RemovedItem } from '@open-lms/contracts';

interface Removed {
  item: CourseItem;
  removedAt: string;
}

const DAY_MS = 86_400_000;
/** By token and course. */
const removed = new Map<string, Removed[]>();
const keyOf = (token: string, courseId: string): string => `${token} ${courseId}`;

const removedFrom = (token: string, courseId: string): Removed[] =>
  removed.get(keyOf(token, courseId)) ?? [];

export function rememberRemoved(token: string, courseId: string, items: CourseItem[]): void {
  const removedAt = new Date().toISOString();
  const taken = items.map((item) => ({ item, removedAt }));
  removed.set(keyOf(token, courseId), [...taken, ...removedFrom(token, courseId)]);
}

/** The API says it to the microsecond, which a Date does not have. */
const removalOf = (removedAt: string): string => removedAt.replace(/Z$/, '000Z');

/** The one taken out last is first. Those of one save share a time, and go by their id then. */
const byRemoval = (one: Removed, other: Removed): number =>
  `${one.removedAt} ${one.item.id}` < `${other.removedAt} ${other.item.id}` ? 1 : -1;

export const listRemoved = (token: string, courseId: string): RemovedItem[] =>
  [...removedFrom(token, courseId)]
    .sort(byRemoval)
    .map(({ item: { id, title, content, started }, removedAt }) => ({
      ...{ id, title, kind: content.kind, started, removedAt },
      removal: removalOf(removedAt),
      keptUntil: new Date(Date.parse(removedAt) + REMOVED_ITEM_DAYS * DAY_MS).toISOString(),
    }));

/** One of the list, and whether that is the removal that was seen, no later one. */
export function findRemoved(
  token: string,
  courseId: string,
  { id, seen }: { id?: string; seen: string | null },
): { item: CourseItem; isSeen: boolean } | undefined {
  const one = removedFrom(token, courseId).find(({ item }) => item.id === id);
  return one && { item: one.item, isSeen: removalOf(one.removedAt) === seen };
}

/** Takes one off the list, once it is back. */
export function takeRemoved(token: string, courseId: string, id: string): void {
  const left = removedFrom(token, courseId).filter(({ item }) => item.id !== id);
  removed.set(keyOf(token, courseId), left);
}
