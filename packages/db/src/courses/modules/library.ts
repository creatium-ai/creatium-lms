import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { copyPage } from '../../lesson-pages/copy.js';
import { type CourseRow } from '../content-values.js';
import { notDeleted } from '../not-deleted.js';
import { inOneLine } from './packages.js';
import { type ItemContentValues, type KeptFile } from './values.js';

const { courses, libraryItems, videos } = schema;

/** As long as the API and the table let the description of an item be. */
const MAX_DESCRIPTION = 500;

/** An item as an author sends it. Without `content` it keeps what it has. */
export interface SentItem {
  id?: string;
  title: string;
  description: string | null;
  content?: ItemContentValues | KeptFile;
}

/** A new item that is a copy of one in the library. What is left out is copied too. */
export interface SentCopy {
  libraryItemId: string;
  title?: string;
  description?: string | null;
}

export interface SentModule {
  id?: string;
  title: string;
  items: (SentItem | SentCopy)[];
}

/** An item with what was copied into it, and where from. */
export interface CopiedItem extends SentItem {
  libraryItemId?: string;
}

export interface CopiedModule extends Omit<SentModule, 'items'> {
  items: CopiedItem[];
}

/** Which item of what was sent, both counted from 0. */
export interface ItemAt {
  module: number;
  item: number;
}

type LibraryRow = typeof libraryItems.$inferSelect;
/** What the library offers under an id: an item of its own, or a course that is one uploaded video. */
type Offered = { item: LibraryRow } | { course: CourseRow };

const isCopy = (item: SentItem | SentCopy): item is SentCopy => 'libraryItemId' in item;

const contentOf = (row: LibraryRow): ItemContentValues => ({
  kind: row.kind,
  contentUrl: row.contentUrl,
  completionRule: row.completionRule,
  completionPercent: row.completionPercent,
  durationSeconds: row.durationSeconds,
  launchTargetId: row.launchTargetId,
  ltiToolId: row.ltiToolId,
  activity: row.activity,
  openIn: row.openIn,
  mayRecord: row.mayRecord,
  // Shared, not copied: an uploaded file never changes.
  fileId: row.fileId,
});

// A page is copied too: writing on in the library must not change what people are reading.
const copyOf = async (
  tx: Transaction,
  row: LibraryRow,
  { title, description }: SentCopy,
): Promise<CopiedItem> => ({
  title: title ?? row.title,
  description: description === undefined ? row.description : description,
  content: { ...contentOf(row), pageId: row.pageId && (await copyPage(tx, row.pageId)) },
  libraryItemId: row.id,
});

// A course is described over several lines, and at more length than an item can be.
const copyOfUpload = (course: CourseRow, { title, description }: SentCopy): CopiedItem => ({
  title: title ?? course.title,
  description:
    description === undefined
      ? inOneLine(course.description ?? '', MAX_DESCRIPTION) || null
      : description,
  content: {
    kind: 'video',
    contentUrl: null,
    videoId: course.videoId,
    completionRule: 'watched_share',
    completionPercent: course.completionPercent,
    durationSeconds: course.durationSeconds,
  },
});

/**
 * The courses that are one uploaded video, held to the end: until this course has the file too,
 * that one cannot let it go, so the sweep never finds it with nobody.
 */
async function offeredUploads(tx: Transaction, organisationId: string, ids: string[]) {
  const found = await tx
    .select()
    .from(courses)
    .where(
      and(
        eq(courses.organisationId, organisationId),
        inArray(courses.id, ids),
        isNotNull(courses.videoId),
        notDeleted,
      ),
    )
    .orderBy(asc(courses.id))
    .for('share');
  const files = found.flatMap(({ videoId }) => videoId ?? []);
  const ready = await tx
    .select({ id: videos.id })
    .from(videos)
    .where(and(inArray(videos.id, files), eq(videos.state, 'ready')));
  const isReady = new Set(ready.map(({ id }) => id));
  return found.filter(({ videoId }) => isReady.has(videoId ?? ''));
}

async function offered(
  tx: Transaction,
  organisationId: string,
  ids: string[],
): Promise<Map<string, Offered>> {
  const rows = await tx
    .select()
    .from(libraryItems)
    .where(
      and(
        eq(libraryItems.organisationId, organisationId),
        inArray(libraryItems.id, ids),
        isNull(libraryItems.archivedAt),
      ),
    );
  const library = new Map<string, Offered>(rows.map((item) => [item.id, { item }]));
  const others = ids.filter((id) => !library.has(id));
  const uploads = others.length > 0 ? await offeredUploads(tx, organisationId, others) : [];
  uploads.forEach((course) => library.set(course.id, { course }));
  return library;
}

/** Copies in what comes from the library, all of it from one look at the library. */
export async function copiedIn(
  tx: Transaction,
  organisationId: string,
  sent: readonly SentModule[],
): Promise<CopiedModule[] | ItemAt> {
  const ids = sent.flatMap(({ items }) => items.filter(isCopy).map((item) => item.libraryItemId));
  const library =
    ids.length > 0
      ? await offered(tx, organisationId, [...new Set(ids)])
      : new Map<string, Offered>();
  const modules: CopiedModule[] = [];
  for (const [module, { items: held, ...rest }] of sent.entries()) {
    const items: CopiedItem[] = [];
    for (const [item, each] of held.entries()) {
      if (!isCopy(each)) {
        items.push(each);
        continue;
      }
      const found = library.get(each.libraryItemId);
      if (!found) {
        return { module, item };
      }
      items.push(
        'item' in found ? await copyOf(tx, found.item, each) : copyOfUpload(found.course, each),
      );
    }
    modules.push({ ...rest, items });
  }
  return modules;
}
