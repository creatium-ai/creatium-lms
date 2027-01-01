import { and, asc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { badgeGoals, badgePictures, badges } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type BadgeRow, type NamedBadgeGoal } from './types.js';

const b = badges;
const g = badgeGoals;

const COLUMNS = {
  id: b.id,
  name: b.name,
  about: b.about,
  shape: b.shape,
  active: b.active,
  revision: b.revision,
  picture: { version: badgePictures.version },
  courseId: g.courseId,
  pathId: g.pathId,
  courseTitle: sql<string | null>`(select c.title from courses c
    where c.id = ${g.courseId} and ${notDeletedIn('c')})`,
  pathTitle: sql<string | null>`(select path.title from learning_paths path
    where path.id = ${g.pathId})`,
  people: sql<number>`(select count(*)::int from badge_awards held
    where held.badge_id = ${b.id} and held.taken_back_at is null)`,
};

const selectBadges = (db: Database | Transaction, organisationId: string, id?: string) =>
  db
    .select(COLUMNS)
    .from(b)
    .leftJoin(g, and(eq(g.badgeId, b.id), eq(g.organisationId, organisationId)))
    .leftJoin(
      badgePictures,
      and(eq(badgePictures.badgeId, b.id), eq(badgePictures.organisationId, organisationId)),
    )
    .where(and(eq(b.organisationId, organisationId), id === undefined ? undefined : eq(b.id, id)))
    .orderBy(asc(b.createdAt), asc(b.id));

type Selected = Awaited<ReturnType<typeof selectBadges>>[number];

function goalOf({ courseId, pathId, courseTitle, pathTitle }: Selected): NamedBadgeGoal {
  if (courseId !== null) {
    return { kind: 'course', id: courseId, title: courseTitle };
  }
  return pathId === null ? { kind: 'hand' } : { kind: 'path', id: pathId, title: pathTitle };
}

const rowOf = (row: Selected): BadgeRow => {
  const { id, name, about, shape, picture, active, revision, people } = row;
  return { id, name, about, shape, picture, active, revision, people, goal: goalOf(row) };
};

/** Every badge of the company, the oldest first. */
export async function listBadges(db: Database, organisationId: string): Promise<BadgeRow[]> {
  return (await selectBadges(db, organisationId)).map(rowOf);
}

export async function findBadge(
  db: Database | Transaction,
  organisationId: string,
  id: string,
): Promise<BadgeRow | undefined> {
  const [row] = await selectBadges(db, organisationId, id);
  return row && rowOf(row);
}
