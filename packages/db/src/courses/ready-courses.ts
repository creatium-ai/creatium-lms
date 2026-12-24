import { inArray } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { createOnce } from '../create-once.js';
import { courseItems, courseModules, libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import { type CourseRow } from './content-values.js';
import { addPublished, sameId } from './sample.js';

/** One link to open. `type` is what the operator calls it, such as `video` or `assessment`. */
export interface ReadyItem {
  type: string;
  title: string;
  description: string | null;
  url: string;
}

/** A course the operator wrote down, with every lesson as a link. */
export interface ReadyCourse {
  title: string;
  description: string | null;
  category: string | null;
  objectives: string[];
  modules: { title: string; items: ReadyItem[] }[];
  /** The addresses of the only companies it is for. Left out, it is for every company. */
  onlyFor?: string[];
}

/**
 * How an item is kept. Every type is a link for now, done when the learner says so: a video needs
 * its length, and an assessment on another site has no type of its own. Look at `type` here once
 * there is one.
 */
const contentOf = ({ url }: ReadyItem) =>
  ({ kind: 'link', contentUrl: url, completionRule: 'on_confirm' }) as const;

export const readyCourseId = (organisationId: string, { title }: ReadyCourse): string =>
  sameId('ready-course', organisationId, title);

/** Puts each link in the library once. Answers the library's id for each address it still has. */
async function addToLibrary(
  tx: Transaction,
  actor: AuditActor,
  items: readonly ReadyItem[],
): Promise<Map<string, string>> {
  const { organisationId } = actor;
  const byId = new Map<string, ReadyItem>();
  for (const item of items) {
    const id = sameId('ready-item', organisationId, item.url);
    byId.set(id, byId.get(id) ?? item);
  }
  const addedBy = actor.type === 'scim_token' ? null : actor.id;
  const rows = [...byId].map(([id, item]) => {
    const { title, description } = item;
    return { id, organisationId, addedBy, title, description, ...contentOf(item) };
  });
  const added = await tx
    .insert(libraryItems)
    .values(rows)
    .onConflictDoNothing({ target: libraryItems.id })
    .returning({ id: libraryItems.id });
  for (const { id } of added) {
    await recordAudit(tx, actor, { action: 'library_item.created', targetId: id, details: {} });
  }
  // One that was there before may have been given another address since.
  const kept = await tx
    .select({ id: libraryItems.id, url: libraryItems.contentUrl })
    .from(libraryItems)
    .where(inArray(libraryItems.id, [...byId.keys()]));
  return new Map(kept.map(({ id, url }) => [url, id]));
}

async function addModules(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  modules: ReadyCourse['modules'],
  library: ReadonlyMap<string, string>,
): Promise<void> {
  const placed = modules.map((module, position) => ({
    ...module,
    id: crypto.randomUUID(),
    position,
  }));
  const mine = { organisationId, courseId };
  await tx
    .insert(courseModules)
    .values(placed.map(({ id, title, position }) => ({ ...mine, id, title, position })));
  await tx.insert(courseItems).values(
    placed.flatMap(({ id: moduleId, items }) =>
      items.map((item, position) => ({
        ...mine,
        ...contentOf(item),
        moduleId,
        position,
        title: item.title,
        description: item.description,
        libraryItemId: library.get(item.url) ?? null,
      })),
    ),
  );
}

async function addOne(tx: Transaction, actor: AuditActor, ready: ReadyCourse): Promise<void> {
  // `objectives` are saved here once a course has a place for them.
  const { title, description, category, modules } = ready;
  const id = readyCourseId(actor.organisationId, ready);
  const values = { id, title, description, category, hasModules: true };
  const course = await addPublished(tx, actor, values);
  if (course) {
    const items = modules.flatMap((module) => module.items);
    await addModules(tx, course, modules, await addToLibrary(tx, actor, items));
  }
}

/**
 * Adds every course the operator wrote down, published: all of them, or none. One that is there
 * stays as its authors left it, and one that was deleted comes back: `giveReadyCourses` is what
 * gives them only once. Answers the first. Nobody is enrolled, so each can be deleted.
 */
export async function addReadyCourses(
  db: Database,
  actor: AuditActor,
  ready: readonly [ReadyCourse, ...ReadyCourse[]],
): Promise<CourseRow> {
  const once = async (): Promise<CourseRow | undefined> => {
    await db.transaction(async (tx) => {
      for (const course of ready) {
        await addOne(tx, actor, course);
      }
    });
    return findCourse(db, actor.organisationId, readyCourseId(actor.organisationId, ready[0]));
  };
  return createOnce<CourseRow, never>(once, {}) as Promise<CourseRow>;
}
