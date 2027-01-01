import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { notDeleted } from '../courses/not-deleted.js';
import { courseItems, courses, courseWikis, lessonPages, lessonPictures } from '../schema.js';
import { type Database } from '../sign-in.js';
import { picturesCanBeFound } from './findable.js';
import { ofOrganisation, type LessonPageRow } from './read.js';
import { beforeSave, findPageVersion, startVersion } from './versions.js';

export interface WrittenPage {
  doc: LessonPageRow['doc'];
  /** Every picture in `doc`, each once. */
  pictureIds: string[];
}

export type SavedPageRow = Pick<LessonPageRow, 'id' | 'revision'>;

/**
 * `no_such_picture`: one in the page is not the organisation's. `changed`: someone saved after it
 * was read. `live`: the course is published or the lesson was removed. Save a new page instead.
 */
export type SavePageResult =
  | { status: 'saved'; page: SavedPageRow }
  | { status: 'not_found' | 'no_such_picture' | 'changed' | 'live' | 'book' };

const saved = { id: lessonPages.id, revision: lessonPages.revision };

// Held, so the sweep takes none of them away before the page that names them is written.
async function holdPictures(tx: Transaction, organisationId: string, ids: string[]) {
  if (ids.length === 0) {
    return true;
  }
  const mine = and(
    eq(lessonPictures.organisationId, organisationId),
    inArray(lessonPictures.id, ids),
    picturesCanBeFound(organisationId, ids),
  );
  const { id } = lessonPictures;
  return (
    (await tx.select({ id }).from(lessonPictures).where(mine).for('key share')).length ===
    ids.length
  );
}

/**
 * Held before the page is looked at, so that its course is neither deleted nor published until the
 * page is written. The company is held after it, as wherever else both are.
 */
async function holdCourseOf(tx: Transaction, organisationId: string, pageId: string) {
  const asLesson = tx
    .select({ courseId: courseItems.courseId })
    .from(courseItems)
    .where(eq(courseItems.pageId, pageId));
  const asWiki = tx
    .select({ courseId: courseWikis.courseId })
    .from(courseWikis)
    .where(eq(courseWikis.pageId, pageId));
  await tx
    .select({ id: courses.id })
    .from(courses)
    .where(
      // A deleted one too: it can be restored, and then published, before the page is written.
      and(
        eq(courses.organisationId, organisationId),
        or(inArray(courses.id, asLesson), inArray(courses.id, asWiki)),
      ),
    )
    .for('share');
}

// A draft can be published before the lesson comes back.
async function isProtected(tx: Transaction, pageId: string): Promise<boolean> {
  const protectedPage = or(eq(courses.published, true), isNotNull(courseItems.removedAt));
  const [item] = await tx
    .select({ id: courseItems.id })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(and(eq(courseItems.pageId, pageId), notDeleted, protectedPage))
    .limit(1);
  return item !== undefined;
}

/** A new page, which no lesson names yet. */
export const addPage = (
  db: Database,
  organisationId: string,
  page: WrittenPage,
  authorId: string | null = null,
): Promise<SavePageResult> =>
  db.transaction(async (tx) => {
    await holdOpenCompany(tx, organisationId, 'share');
    if (!(await holdPictures(tx, organisationId, page.pictureIds))) {
      return { status: 'no_such_picture' };
    }
    const [row] = await tx
      .insert(lessonPages)
      .values({ organisationId, ...page })
      .returning(saved);
    await startVersion(tx, organisationId, row.id, authorId);
    return { status: 'saved', page: row };
  });

interface Restore {
  versionId: string;
  read: (doc: WrittenPage['doc']) => WrittenPage;
}

async function restored(tx: Transaction, org: string, id: string, { versionId, read }: Restore) {
  const doc = await findPageVersion(tx, org, id, versionId);
  return doc && read(doc);
}

/** So too for an earlier version, which may be from before the page was a book. */
const isPlainOverBook = ({ isBook }: { isBook: boolean }, { doc }: WrittenPage): boolean =>
  isBook && !('book' in doc);

async function rewrite(tx: Transaction, id: string, page: WrittenPage): Promise<SavedPageRow> {
  // The time of writing: `now()` is from before the wait for the course, and a file uploaded in
  // the meantime would seem to come after this text. See `isWrittenSince`.
  const updatedAt = sql`clock_timestamp()`;
  const [row] = await tx
    .update(lessonPages)
    .set({ ...page, revision: sql`${lessonPages.revision} + 1`, updatedAt })
    .where(eq(lessonPages.id, id))
    .returning(saved);
  return row;
}

/** Writes over a page that nobody is learning from yet. */
export const savePage = (
  db: Database,
  organisationId: string,
  { id, revision, keepPrevious }: SavedPageRow & { keepPrevious?: boolean },
  change: WrittenPage | Restore,
  authorId: string | null = null,
): Promise<SavePageResult> =>
  db.transaction(async (tx) => {
    await holdCourseOf(tx, organisationId, id);
    await holdOpenCompany(tx, organisationId, 'share');
    const [held] = await tx
      .select({ ...saved, isBook: sql<boolean>`${lessonPages.doc} ? 'book'` })
      .from(lessonPages)
      .where(ofOrganisation(organisationId, id))
      .for('no key update');
    if (!held) {
      return { status: 'not_found' };
    }
    if (await isProtected(tx, held.id)) {
      return { status: 'live' };
    }
    if (held.revision !== revision) {
      return { status: 'changed' };
    }
    const page = 'versionId' in change ? await restored(tx, organisationId, id, change) : change;
    if (!page) {
      return { status: 'not_found' };
    }
    if (isPlainOverBook(held, page)) {
      return { status: 'book' };
    }
    if (!(await holdPictures(tx, organisationId, page.pictureIds))) {
      return { status: 'no_such_picture' };
    }
    await beforeSave(tx, organisationId, id, authorId, keepPrevious || 'versionId' in change);
    return { status: 'saved', page: await rewrite(tx, held.id, page) };
  });
