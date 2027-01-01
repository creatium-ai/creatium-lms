import {
  and,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { librarySkillIds } from '../assessment-skills.js';
import { hasText } from '../search-text.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { toPage, type Page } from '../courses/paging.js';
import { timeText } from '../courses/raw.js';
import { isH5p } from '../courses/scorm/rule.js';
import { lessonFiles, libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type LibraryItemRecord, type LibraryKindName } from './types.js';

/** The last item of a page. `at` is when it was added, as text, to the microsecond. */
export interface LibraryListKey {
  at: string;
  id: string;
}

export interface LibraryFilter {
  organisationId: string;
  search?: string;
  /** Only items of these kinds. Without it, of any. */
  kinds?: readonly LibraryKindName[];
  /** What an item is shown as: a link that is a video is found with the videos. */
  shownAs?: LibraryKindName;
  /** True lists what was put away, false what is offered. */
  archived: boolean;
  after?: LibraryListKey;
  limit: number;
  /** Include package presence outside the current filters and page. */
  withPackagePresence?: boolean;
}

// By hand: Drizzle leaves the table out of a name when it selects from one table, and `id` would
// then be the course item's.
const usedInCourses = sql<number>`(
  select count(distinct used.course_id)::int from course_items used
  join courses c on c.id = used.course_id and ${notDeletedIn('c')}
  where used.library_item_id = library_items.id and used.removed_at is null)`;

const madeWithH5p = sql<boolean>`exists (
  select 1 from scorm_packages p
  where p.library_item_id = library_items.id and ${isH5p(sql`p.scorm_version`)})`;

const record = {
  ...getTableColumns(libraryItems),
  usedInCourses,
  skillIds: librarySkillIds,
  isH5p: madeWithH5p,
};
const itsFile = eq(lessonFiles.id, libraryItems.fileId);

const LABELLED = ['video', 'coach', 'roleplay'] as const;

/** A link counts as what it is labelled; one with a label no kind has stays with the links. */
function isShownAs(kind: LibraryKindName) {
  const isKind = eq(libraryItems.kind, kind);
  if (kind === 'page' || kind === 'file' || kind === 'lti' || kind === 'scorm' || kind === 'cmi5') {
    return isKind;
  }
  return kind === 'link'
    ? and(
        isKind,
        or(isNull(libraryItems.activity), notInArray(libraryItems.activity, [...LABELLED])),
      )
    : or(isKind, eq(libraryItems.activity, kind));
}

export const inLibrary = (organisationId: string, id: string, kinds?: readonly LibraryKindName[]) =>
  and(
    eq(libraryItems.id, id),
    eq(libraryItems.organisationId, organisationId),
    kinds ? inArray(libraryItems.kind, [...kinds]) : undefined,
  );

/** The item as it is, held until the transaction ends. */
export async function held(
  tx: Transaction,
  actor: AuditActor,
  id: string,
  kinds?: readonly LibraryKindName[],
) {
  const [item] = await tx
    .select()
    .from(libraryItems)
    .where(inLibrary(actor.organisationId, id, kinds))
    .for('update');
  if (!item) {
    return undefined;
  }
  // The lock may have waited for an edit. Read its committed skill links in a fresh statement.
  const skillIds =
    item.kind === 'lti' && item.activity === 'assessment' ? await heldSkillIds(tx, id) : [];
  return { ...item, skillIds };
}

async function heldSkillIds(tx: Transaction, id: string) {
  const [row] = await tx
    .select({ skillIds: librarySkillIds })
    .from(libraryItems)
    .where(eq(libraryItems.id, id));
  return row.skillIds;
}

export async function findLibraryItem(
  db: Database,
  organisationId: string,
  id: string,
  kinds?: readonly LibraryKindName[],
): Promise<LibraryItemRecord | undefined> {
  const [found] = await db
    .select({ item: record, file: lessonFiles })
    .from(libraryItems)
    .leftJoin(lessonFiles, itsFile)
    .where(inLibrary(organisationId, id, kinds));
  return found && { ...found.item, file: found.file };
}

export interface LibraryListSummary {
  /** How many fit the filter, over all pages. */
  total: number;
  hasPackageItems?: boolean;
}

export interface LibraryPage extends Page<LibraryItemRecord, LibraryListKey>, LibraryListSummary {}

async function librarySummary(
  db: Database,
  filter: LibraryFilter,
  fits: ReturnType<typeof and>,
): Promise<LibraryListSummary> {
  if (!filter.withPackagePresence) {
    return { total: await db.$count(libraryItems, fits) };
  }
  const packages = db
    .select({ id: libraryItems.id })
    .from(libraryItems)
    .where(
      and(
        eq(libraryItems.organisationId, filter.organisationId),
        inArray(libraryItems.kind, ['scorm', 'cmi5']),
      ),
    );
  const [summary] = await db
    .select({ total: count(), hasPackageItems: exists(packages).mapWith(Boolean) })
    .from(libraryItems)
    .where(fits);
  return summary;
}

/** One item more than the limit when there is a next page, newest first, searched by title. */
export async function libraryRows(db: Database, filter: LibraryFilter) {
  const { after } = filter;
  const fits = and(
    eq(libraryItems.organisationId, filter.organisationId),
    filter.archived ? isNotNull(libraryItems.archivedAt) : isNull(libraryItems.archivedAt),
    filter.search ? hasText(libraryItems.title, filter.search) : undefined,
    filter.shownAs ? isShownAs(filter.shownAs) : undefined,
    filter.kinds ? inArray(libraryItems.kind, [...filter.kinds]) : undefined,
  );
  const further = after
    ? sql`(${libraryItems.createdAt}, ${libraryItems.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;
  const summary = await librarySummary(db, filter, fits);
  const rows = await db
    .select({ item: record, file: lessonFiles, at: timeText(sql`${libraryItems.createdAt}`) })
    .from(libraryItems)
    .leftJoin(lessonFiles, itsFile)
    .where(and(fits, further))
    .orderBy(desc(libraryItems.createdAt), desc(libraryItems.id))
    .limit(filter.limit + 1);
  return { rows: rows.map(({ item, file, at }) => ({ item: { ...item, file }, at })), ...summary };
}

/** Newest first, searched by title. */
export async function listLibraryItems(db: Database, filter: LibraryFilter): Promise<LibraryPage> {
  const { rows, ...summary } = await libraryRows(db, filter);
  const page = toPage(rows, filter.limit, (row) => ({ at: row.at, id: row.item.id }));
  return { items: page.items.map((row) => row.item), next: page.next, ...summary };
}
