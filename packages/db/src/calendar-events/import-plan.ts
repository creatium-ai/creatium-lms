import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isDeleted } from '../courses/not-deleted.js';
import { calendarEvents, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { newTimesOf, peopleKey, type NewTimes } from './import-people.js';
import { countComing, notOver, WORDS } from './read.js';
import { type ImportedEvent, type ImportedFile, type ImportPlan } from './types.js';

const e = calendarEvents;

const standing = (db: Database | Transaction, organisationId: string, uids: readonly string[]) =>
  db
    .select({
      ...WORDS,
      timeZone: e.timeZone,
      uid: e.importUid,
      part: e.importPart,
      hash: e.importHash,
      isComing: sql<boolean>`${notOver}`,
      audience: e.audience,
      courseId: e.courseId,
      isHidden: sql<boolean>`${isDeleted}`,
    })
    .from(e)
    .leftJoin(
      courses,
      and(eq(courses.id, e.courseId), eq(courses.organisationId, e.organisationId)),
    )
    .where(and(eq(e.organisationId, organisationId), inArray(e.importUid, [...uids])))
    .orderBy(asc(e.startsAt), asc(e.id));
export type Standing = Awaited<ReturnType<typeof standing>>[number];

/** What a file does, with the rows it does it to. */
export interface Steps {
  added: ImportedEvent[];
  newTimes: NewTimes;
  changed: { now: Standing; next: ImportedEvent }[];
  gone: Standing[];
  same: number;
  hidden: number;
  /** Whether there are more events to come than before, or others. */
  brings: boolean;
  /** How many events are to come after it. */
  coming: number;
}

const placeOf = ({ uid, part }: { uid: string | null; part: string | null }) => `${uid} ${part}`;

const fileNameOf = ({ uid, part }: Standing) => ({ uid: uid ?? '', part: part ?? '' });

/** Compares a file with what came from it before. An event that is over stays as it was. */
export async function stepsOf(
  db: Database | Transaction,
  organisationId: string,
  { events, whole, isOver }: ImportedFile,
): Promise<Steps> {
  const uids = [...new Set([...whole, ...events.map(({ uid }) => uid)])];
  const rows = await standing(db, organisationId, uids);
  const here = new Map(rows.map((row) => [placeOf(row), row]));
  const named = new Set(events.map(placeOf));
  const toldWhole = new Set<string | null>(whole);
  const added = events.filter((event) => !here.has(placeOf(event)));
  const changed = events.flatMap((next) => {
    const now = here.get(placeOf(next));
    return now && now.hash !== next.hash ? [{ now, next }] : [];
  });
  const gone = rows.filter(
    (row) =>
      row.isComing &&
      toldWhole.has(row.uid) &&
      !named.has(placeOf(row)) &&
      !isOver(fileNameOf(row)),
  );
  const back = changed.filter(({ now }) => !now.isComing).length;
  const before = await countComing(db, organisationId);
  return {
    ...{ added, changed, gone, same: events.length - added.length - changed.length },
    newTimes: await newTimesOf(db, organisationId, rows, added),
    hidden: rows.filter((row) => row.isHidden && named.has(placeOf(row))).length,
    brings: added.length + back > 0,
    coming: before + added.length + back - gone.length,
  };
}

/** Who a new event is for, as far as that is known without asking. */
function knownPeople({ leaders, unclear }: NewTimes, { uid }: ImportedEvent): string {
  const leader = leaders.get(uid);
  if (leader) {
    return peopleKey(leader);
  }
  return unclear.has(uid) ? 'unclear' : 'new';
}

const keyOf = ({ added, changed, gone, newTimes }: Steps): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        added.map((event) => [placeOf(event), event.hash, knownPeople(newTimes, event)]),
        changed.map(({ now, next }) => [now.id, now.revision, next.hash]),
        gone.map(({ id, revision }) => [id, revision]),
      ]),
    )
    .digest('hex');

export function planOf(steps: Steps): ImportPlan {
  const { added, changed, gone, same, hidden, newTimes } = steps;
  const following = added.filter(({ uid }) => newTimes.leaders.has(uid)).length;
  const titles = new Map(added.map(({ uid, title }) => [uid, title]));
  return {
    key: keyOf(steps),
    counts: {
      ...{ new: added.length, changed: changed.length, gone: gone.length },
      ...{ same, following, hidden },
    },
    unclear: [...newTimes.unclear].map((uid) => titles.get(uid) ?? ''),
    // First what goes away: of a long list only the start is seen.
    steps: [
      ...gone.map((event) => ({ state: 'gone' as const, event })),
      ...changed.map(({ next }) => ({ state: 'changed' as const, event: next })),
      ...added.map((event) => ({ state: 'new' as const, event })),
    ],
  };
}
