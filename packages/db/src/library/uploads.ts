import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { hasText } from '../search-text.js';
import { type CourseRow } from '../courses/authoring.js';
import { notDeleted, notDeletedIn } from '../courses/not-deleted.js';
import { toPage, type Page } from '../courses/paging.js';
import { timeText } from '../courses/raw.js';
import { courses, videos } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type VideoRow } from '../videos/uploads.js';
import {
  libraryRows,
  type LibraryFilter,
  type LibraryListKey,
  type LibraryListSummary,
} from './read.js';
import { type LibraryItemRecord } from './types.js';

/** An uploaded video. It is the whole of the course it was uploaded to, and is changed there. */
export interface UploadedVideo {
  course: CourseRow;
  video: VideoRow;
  /** How many other courses have the same file now, as the whole of them or in a module. */
  usedInCourses: number;
}

// By hand, as the library's own count. Both read the courses of one organisation.
const usedInCourses = sql<number>`(select count(*)::int from (
  select c.id from courses c
  where c.organisation_id = courses.organisation_id and c.video_id = courses.video_id
    and c.id <> courses.id and ${notDeletedIn('c')}
  union select used.course_id from course_items used
  join courses c on c.id = used.course_id and ${notDeletedIn('c')}
  where used.video_id = courses.video_id
) others)`;

/** One more than the limit, newest first, with how many fit the search over all pages. */
async function uploadRows(db: Database, filter: LibraryFilter) {
  const { after } = filter;
  const fits = and(
    eq(courses.organisationId, filter.organisationId),
    isNotNull(courses.videoId),
    notDeleted,
    filter.search ? hasText(courses.title, filter.search) : undefined,
  );
  const further = after
    ? sql`(${courses.createdAt}, ${courses.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;
  const total = await db.$count(courses, fits);
  const rows = await db
    .select({
      course: courses,
      video: videos,
      usedInCourses,
      at: timeText(sql`${courses.createdAt}`),
    })
    .from(courses)
    .innerJoin(
      videos,
      and(eq(videos.id, courses.videoId), eq(videos.organisationId, courses.organisationId)),
    )
    .where(and(fits, further))
    .orderBy(desc(courses.createdAt), desc(courses.id))
    .limit(filter.limit + 1);
  return { rows, total };
}

interface Placed extends LibraryListKey {
  entry: LibraryItemRecord | UploadedVideo;
}

// Both are written in one fixed form, so as text they stand in the order the database gives them.
const placeOf = ({ at, id }: LibraryListKey): string => `${at} ${id}`;
const newestFirst = (one: Placed, other: Placed): number =>
  placeOf(one) < placeOf(other) ? 1 : -1;

export interface LibraryPageWithUploads
  extends Page<Placed['entry'], LibraryListKey>, LibraryListSummary {}

/** The library with the uploaded videos among its items, newest first. */
export async function listLibraryWithUploads(
  db: Database,
  filter: LibraryFilter,
): Promise<LibraryPageWithUploads> {
  const { rows: items, ...summary } = await libraryRows(db, filter);
  const uploads = await uploadRows(db, filter);
  const rows: Placed[] = [
    ...items.map(({ item, at }) => ({ at, id: item.id, entry: item })),
    ...uploads.rows.map(({ at, ...entry }) => ({ at, id: entry.course.id, entry })),
  ];
  const page = toPage(rows.sort(newestFirst), filter.limit, ({ at, id }) => ({ at, id }));
  return {
    items: page.items.map(({ entry }) => entry),
    next: page.next,
    ...summary,
    total: summary.total + uploads.total,
  };
}
