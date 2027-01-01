import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { calendarEvents } from '../schema.js';
import { type Database } from '../sign-in.js';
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
    })
    .from(e)
    .where(and(eq(e.organisationId, organisationId), inArray(e.importUid, [...uids])))
    .orderBy(asc(e.startsAt), asc(e.id));
export type Standing = Awaited<ReturnType<typeof standing>>[number];

/** What a file does, with the rows it does it to. */
export interface Steps {
  added: ImportedEvent[];
  changed: { now: Standing; next: ImportedEvent }[];
  gone: Standing[];
  same: number;
  /** How many events are to come after it. */
  coming: number;
}

const placeOf = ({ uid, part }: { uid: string | null; part: string | null }) => `${uid} ${part}`;

/** Compares a file with what came from it before. An event that is over stays as it was. */
export async function stepsOf(
  db: Database | Transaction,
  organisationId: string,
  { events, whole }: ImportedFile,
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
    (row) => row.isComing && toldWhole.has(row.uid) && !named.has(placeOf(row)),
  );
  const back = changed.filter(({ now }) => !now.isComing).length;
  const before = await countComing(db, organisationId);
  return {
    ...{ added, changed, gone, same: events.length - added.length - changed.length },
    coming: before + added.length + back - gone.length,
  };
}

const keyOf = ({ added, changed, gone }: Steps): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        added.map((event) => [placeOf(event), event.hash]),
        changed.map(({ now, next }) => [now.id, now.revision, next.hash]),
        gone.map(({ id, revision }) => [id, revision]),
      ]),
    )
    .digest('hex');

export function planOf(steps: Steps): ImportPlan {
  const { added, changed, gone, same } = steps;
  return {
    key: keyOf(steps),
    counts: { new: added.length, changed: changed.length, gone: gone.length, same },
    steps: [
      ...added.map((event) => ({ state: 'new' as const, event })),
      ...changed.map(({ next }) => ({ state: 'changed' as const, event: next })),
      ...gone.map((event) => ({ state: 'gone' as const, event })),
    ],
  };
}
