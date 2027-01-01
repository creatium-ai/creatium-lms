import 'server-only';
import type { Gradebook, GradebookRow } from '@open-lms/contracts';
import { fetchGradebook } from '../../../../_api/course-grades';
import { categoryLines, gradeText, lessonLines, type LessonLine } from '../../../../_grades/words';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import type { SearchState } from '../../../_list/search-state';
import { gradebookApiQuery } from './address';

type Categories = NonNullable<Gradebook['categories']>;
type Rules = Pick<Gradebook, 'lessons' | 'levels'> & { categories: Categories };

/** One person: a line for each lesson, in the order of the columns. */
export interface PersonGrades {
  key: string;
  userId: string;
  name: string;
  lines: LessonLine[];
  /** The grade in each category, in their order. Null while there is none. */
  totals: (string | null)[];
  /** Null while no lesson that counts has a score. */
  grade: string | null;
}

export type GradebookView =
  | { kind: 'missing' }
  | {
      kind: 'book';
      title: string | null;
      enabled: boolean;
      lessons: Gradebook['lessons'];
      /** None while the course gives no grade. */
      categories: Categories;
      list: PageLoad<SearchState, PersonGrades>;
    };

const NO_NAME = 'No name';

const toPerson =
  ({ lessons, categories, levels }: Rules) =>
  (row: GradebookRow) => ({
    key: row.enrolmentId,
    userId: row.userId,
    name: row.displayName ?? row.email ?? NO_NAME,
    lines: lessonLines(lessons, row.scores),
    totals: categoryLines(lessons, row.grade, categories).map(({ grade }) => grade),
    grade: gradeText(row.grade, levels),
  });

/** What is shown of the book itself. A course that gives no grade has no totals to show. */
function shownOf(book: Partial<Gradebook>) {
  const { course, enabled = false, lessons = [], levels, categories = [] } = book;
  const title = course?.title ?? null;
  return { title, enabled, lessons, levels, categories: enabled ? categories : [] };
}

/** One page of a course's gradebook, or the reason there is none. */
export async function loadGradebook(courseId: string, state: SearchState): Promise<GradebookView> {
  let book: Gradebook | null = null;
  let missing = false;
  const page = await loadPage(state, async (asked) => {
    const answer = await fetchGradebook(courseId, gradebookApiQuery(asked));
    book = answer.ok ? answer.data : null;
    missing = !answer.ok && answer.kind === 'not_found';
    return answer;
  });
  if (missing) {
    return { kind: 'missing' };
  }
  const { levels, ...shown } = shownOf(book ?? {});
  const person = toPerson({ ...shown, levels });
  const list = page.kind === 'rows' ? { ...page, rows: page.rows.map(person) } : page;
  return { kind: 'book', ...shown, list };
}
