import { sql } from 'drizzle-orm';
import { type CourseKindName } from '../courses/authoring.js';
import { type Learner } from '../courses/my-course.js';
import { toPage, type Page } from '../courses/paging.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { BY_PLACE, isAfter, isStillThere, scopeOf, type LessonPlace } from './place.js';
import { textOfPage } from './page-words.js';
import { lessonsSearched, lockedPackages } from './searched.js';
import { pieceOf, queryOf, termsOf, wordsIn, type Piece } from './words.js';

export interface LessonSearch extends Learner {
  typed: string;
  /** The last lesson of the page before. */
  after?: LessonPlace;
  limit: number;
}

export interface FoundLesson {
  courseId: string;
  courseTitle: string;
  /** Null for a course without modules, which is one lesson. */
  itemId: string | null;
  kind: CourseKindName;
  title: string;
  /** Null when the words are in the title alone. */
  piece: Piece | null;
}

interface Row
  extends Omit<FoundLesson, 'piece'>, Omit<LessonPlace, 'courseId' | 'itemId' | 'scope'> {
  goesOn: boolean;
  description: string | null;
  doc: unknown;
}
type NoLesson = Pick<Row, 'goesOn'> & { courseId: null };
const isLesson = (row: Row | NoLesson): row is Row => row.courseId !== null;

const TITLE = wordsIn(sql`coalesce(l.title, '')`);
const DESCRIPTION = wordsIn(sql`coalesce(l.description, '')`);

/**
 * Lessons with every one of the words, by title first, then by description, then by page. The hits
 * are `materialized`, or Postgres makes the words of a title anew each time it looks at the tier.
 *
 * `goesOn` is read with them, so a save in between cannot part the two. Its row comes without a
 * lesson when there are none.
 */
const found = (
  { after, limit, ...learner }: LessonSearch,
  terms: readonly string[],
  blocked: string[],
) => sql`
  with searched as (${lessonsSearched(learner, blocked)}),
  worded as (
    select l.*, p.id as page, ${TITLE} as in_title, ${DESCRIPTION} as in_description,
      coalesce(p.words, ''::tsvector) as in_page
    from searched l left join lesson_pages p on p.id = l.page_id),
  hits as materialized (
    select w.course_id, w.course_title, w.item_id, w.kind, w.title, w.description, w.page,
      w.enrolled_at, w.modules_revision, w.module_position, w.item_position,
      case when w.in_title @@ q.words then 0
      when (w.in_title || w.in_description) @@ q.words then 1 else 2 end as tier
    from worded w, (select ${queryOf(terms)} as words) q
    where (w.in_title || w.in_description || w.in_page) @@ q.words),
  shown as (
    select * from hits where ${after ? isAfter(after) : sql`true`}
    order by ${BY_PLACE} limit ${limit + 1})
  select s."goesOn", h.course_id::text as "courseId", h.course_title as "courseTitle",
    h.item_id::text as "itemId", h.kind, coalesce(h.title, h.course_title) as "title",
    h.description, p.doc, h.tier, ${timeText(sql`h.enrolled_at`)} as "at",
    h.modules_revision as revision, h.module_position as "module", h.item_position as "item"
  from (select ${after ? isStillThere(learner, after) : sql`true`} as "goesOn") s
  left join shown h on true left join lesson_pages p on p.id = h.page order by ${BY_PLACE}`;

const toLesson = (row: Row, terms: readonly string[]): FoundLesson => ({
  courseId: row.courseId,
  courseTitle: row.courseTitle,
  itemId: row.itemId,
  kind: row.kind,
  title: row.title,
  piece: pieceOf(row.description ?? '', terms) ?? pieceOf(textOfPage(row.doc), terms),
});
const placeOf = (
  learner: Learner,
  { tier, at, courseId, revision, module, item, itemId }: Row,
): LessonPlace => ({
  tier,
  at,
  courseId,
  scope: scopeOf(learner, courseId),
  revision,
  module,
  item,
  itemId,
});

/**
 * The lessons of a person's own courses with these words in them. Null when the last lesson of the
 * page before has another place now, and the list has to start again.
 */
export async function searchMyLessons(
  db: Database,
  search: LessonSearch,
): Promise<Page<FoundLesson, LessonPlace> | null> {
  const terms = termsOf(search.typed);
  if (terms.length === 0) {
    return { items: [], next: null };
  }
  if (search.after && search.after.scope !== scopeOf(search, search.after.courseId)) {
    return null;
  }
  const blocked = await lockedPackages(db, search);
  const rows = await rowsOf<Row | NoLesson>(db, found(search, terms, blocked));
  if (!rows[0].goesOn) {
    return null;
  }
  const { items, next } = toPage(rows.filter(isLesson), search.limit, (row) =>
    placeOf(search, row),
  );
  return { items: items.map((row) => toLesson(row, terms)), next };
}
