import { sql } from 'drizzle-orm';
import { type CourseKindName } from '../courses/authoring.js';
import { type Learner } from '../courses/my-course.js';
import { toPage, type Page } from '../courses/paging.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { textOfPage } from './page-words.js';
import { lessonsSearched, lockedPackages } from './searched.js';
import { pieceOf, queryOf, termsOf, wordsIn, type Piece } from './words.js';

export interface LessonSearch extends Learner {
  typed: string;
  /** How many results came before this page. */
  skip: number;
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

interface Row extends Omit<FoundLesson, 'piece'> {
  description: string | null;
  doc: unknown;
}

const TITLE = wordsIn(sql`coalesce(l.title, '')`);
const DESCRIPTION = wordsIn(sql`coalesce(l.description, '')`);

/** Lessons with every one of the words, by title first, then by description, then by page. */
const found = (
  { skip, limit, ...learner }: LessonSearch,
  terms: readonly string[],
  blocked: string[],
) => sql`
  with searched as (${lessonsSearched(learner, blocked)}),
  worded as (
    select l.*, p.id as page, ${TITLE} as in_title, ${DESCRIPTION} as in_description,
      coalesce(p.words, ''::tsvector) as in_page
    from searched l left join lesson_pages p on p.id = l.page_id),
  hits as (
    select w.*, row_number() over (order by
      not (w.in_title @@ q.words), not ((w.in_title || w.in_description) @@ q.words),
      w.enrolled_at desc, w.course_id, w.module_position, w.item_position, w.item_id) as place
    from worded w, (select ${queryOf(terms)} as words) q
    where (w.in_title || w.in_description || w.in_page) @@ q.words
    order by place offset ${skip} limit ${limit + 1})
  select h.course_id::text as "courseId", h.course_title as "courseTitle",
    h.item_id::text as "itemId", h.kind, coalesce(h.title, h.course_title) as "title",
    h.description, p.doc
  from hits h left join lesson_pages p on p.id = h.page order by h.place`;

const toLesson = ({ description, doc, ...lesson }: Row, terms: readonly string[]): FoundLesson => ({
  ...lesson,
  piece: pieceOf(description ?? '', terms) ?? pieceOf(textOfPage(doc), terms),
});

/** The lessons of a person's own courses with these words in them. */
export async function searchMyLessons(
  db: Database,
  search: LessonSearch,
): Promise<Page<FoundLesson, { skip: number }>> {
  const terms = termsOf(search.typed);
  if (terms.length === 0) {
    return { items: [], next: null };
  }
  const rows = await rowsOf<Row>(db, found(search, terms, await lockedPackages(db, search)));
  const { items, next } = toPage(rows, search.limit, () => ({ skip: search.skip + search.limit }));
  return { items: items.map((row) => toLesson(row, terms)), next };
}
