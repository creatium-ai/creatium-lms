// Which package each lesson of the mock API plays, and the real one's rule for an upload that says
// which one its page showed.
import { randomUUID } from 'node:crypto';
import type { CourseItem, CourseModules, ItemPackage } from '@open-lms/contracts';

interface Played extends ItemPackage {
  /** Uploaded by the person of the token, not by the other admin a test makes up. */
  isMine: boolean;
}

const SEEDED = { title: 'Working at height', createdAt: '2026-11-03T09:00:00.000Z', isMine: false };
const played = new Map<string, Map<string, Played>>();

const isPackage = ({ kind }: CourseItem['content']): boolean => kind === 'scorm' || kind === 'cmi5';

function playedFor(token: string): Map<string, Played> {
  const known = played.get(token) ?? new Map<string, Played>();
  played.set(token, known);
  return known;
}

/** A lesson that had its package from the start gets one when it is first asked for. */
function packageAt(token: string, id: string): Played {
  const known = playedFor(token);
  const now = known.get(id) ?? { id: randomUUID(), ...SEEDED };
  known.set(id, now);
  return now;
}

/** `id`: of the lesson, or of a course that is one part. */
export function putPlayed(
  token: string,
  id: string,
  { id: packageId, title, createdAt }: ItemPackage,
  isMine = true,
): void {
  playedFor(token).set(id, { id: packageId, title, createdAt, isMine });
}

/** Another admin uploads one behind the page's back. */
export const replaceBehind = (token: string, id: string, title: string): void =>
  putPlayed(token, id, { id: randomUUID(), title, createdAt: new Date().toISOString() }, false);

function withPackage(token: string, item: CourseItem): CourseItem {
  if (!isPackage(item.content)) {
    return { ...item, package: null };
  }
  const { isMine: _isMine, ...now } = packageAt(token, item.id);
  return { ...item, package: now };
}

export const withPackages = (token: string, course: CourseModules): CourseModules => ({
  ...course,
  modules: course.modules.map((module) => ({
    ...module,
    items: module.items.map((item) => withPackage(token, item)),
  })),
});

/** `seen`: as the upload's address says it. Null when it says nothing. */
export function isReplaced(
  token: string,
  { modules }: CourseModules,
  id: string,
  seen: string | null,
): boolean {
  const item = modules.flatMap(({ items }) => items).find((one) => one.id === id);
  const now = item && isPackage(item.content) ? packageAt(token, id) : undefined;
  return seen !== null && (now?.id ?? 'none') !== seen && !now?.isMine;
}
