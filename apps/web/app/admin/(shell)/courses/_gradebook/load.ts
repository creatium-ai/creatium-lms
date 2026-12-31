import 'server-only';
import type { Gradebook, GradebookRow } from '@open-lms/contracts';
import { fetchGradebook } from '../../../../_api/course-grades';
import { gradeText, lessonLines, type LessonLine } from '../../../../_grades/words';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import type { SearchState } from '../../../_list/search-state';
import { gradebookApiQuery } from './address';

/** One person: a line for each lesson, in the order of the columns. */
export interface PersonGrades {
  key: string;
  name: string;
  lines: LessonLine[];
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
      list: PageLoad<SearchState, PersonGrades>;
    };

const NO_NAME = 'No name';

const toPerson = (lessons: Gradebook['lessons']) => (row: GradebookRow) => ({
  key: row.enrolmentId,
  name: row.displayName ?? row.email ?? NO_NAME,
  lines: lessonLines(lessons, row.scores),
  grade: gradeText(row.grade),
});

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
  const { course, enabled = false, lessons = [] } = (book ?? {}) as Partial<Gradebook>;
  const list = page.kind === 'rows' ? { ...page, rows: page.rows.map(toPerson(lessons)) } : page;
  return { kind: 'book', title: course?.title ?? null, enabled, lessons, list };
}
