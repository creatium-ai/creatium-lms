import { and, eq, inArray } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { createOnce } from '../create-once.js';
import { courseItems, courseModules, libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findCourse } from './authoring.js';
import {
  type CourseRow,
  linkColumns,
  type LinkActivityName,
  type LinkOpeningName,
} from './content-values.js';
import { bringBack } from './restore.js';
import { addPublished, sameId } from './sample.js';

/** One link to open. `type` is what someone does there; `link` is a web page. */
export interface ReadyItem {
  type: 'link' | LinkActivityName;
  title: string;
  description: string | null;
  url: string;
  /** Left out, it opens in a new tab. Not every site can be shown inside the course page. */
  openIn?: LinkOpeningName;
  /** Its frame may use the microphone, the camera and the screen: a coach, roleplay or simulation. */
  mayRecord?: boolean;
}

/** A course the operator wrote down, with every lesson as a link. */
export interface ReadyCourse {
  title: string;
  description: string | null;
  category: string | null;
  objectives: string[];
  modules: { title: string; items: ReadyItem[] }[];
  /**
   * The ids of the only companies it is for. Left out, it is for every company. Never an address:
   * whoever signs up first can take one.
   */
  onlyFor?: string[];
}

/** Every type is kept as a link, done when the learner says so, and labelled with what it is. */
const contentOf = ({ type, url, openIn, mayRecord }: ReadyItem) =>
  ({
    kind: 'link',
    contentUrl: url,
    completionRule: 'on_confirm',
    ...linkColumns({ activity: type === 'link' ? null : type, openIn, mayRecord }),
  }) as const;

export const readyCourseId = (organisationId: string, { title }: ReadyCourse): string =>
  sameId('ready-course', organisationId, title);

/** What makes two links the same one in the library: where it leads, what it is and how it opens. */
function linkKey(url: string | null, shown: ReturnType<typeof linkColumns>): string {
  return [url, shown.activity ?? 'link', shown.openIn, shown.mayRecord].join(' ');
}
const keyOfItem = (item: ReadyItem): string => linkKey(item.url, contentOf(item));

/** Puts each link in the library once. Answers the library's id for each link it still has. */
async function addToLibrary(
  tx: Transaction,
  actor: AuditActor,
  items: readonly ReadyItem[],
): Promise<Map<string, string>> {
  const { organisationId } = actor;
  const byId = new Map<string, ReadyItem>();
  for (const item of items) {
    const id = sameId('ready-item', organisationId, keyOfItem(item));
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
  // One that was there before may have been changed since.
  const kept = await tx
    .select()
    .from(libraryItems)
    .where(and(inArray(libraryItems.id, [...byId.keys()]), eq(libraryItems.kind, 'link')));
  return new Map(kept.map((row) => [linkKey(row.contentUrl, row), row.id]));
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
        libraryItemId: library.get(keyOfItem(item)) ?? null,
      })),
    ),
  );
}

async function addOne(tx: Transaction, actor: AuditActor, ready: ReadyCourse): Promise<void> {
  const { title, description, category, objectives, modules } = ready;
  const id = readyCourseId(actor.organisationId, ready);
  const values = { id, title, description, category, objectives, hasModules: true };
  const course = await addPublished(tx, actor, values);
  if (course) {
    const items = modules.flatMap((module) => module.items);
    await addModules(tx, course, modules, await addToLibrary(tx, actor, items));
  } else {
    await bringBack(tx, actor, id);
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
