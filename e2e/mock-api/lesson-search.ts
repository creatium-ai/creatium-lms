// The search inside the lessons of the learner's courses, best first, as the API answers it: every
// word has to start one in the title, the description or the written page.
import {
  LessonSearchQuery,
  type FoundLesson,
  type FoundLessons,
  type FoundPiece,
} from '@open-lms/contracts';
import { NOT_VALID, ok, type Answer } from './learning.ts';
import { itemId } from './module-courses.ts';
import type { MockEnrolment } from './courses.ts';
import type { Session } from './sessions.ts';

/** What is written in a few of the lessons. */
const WRITTEN: Readonly<Record<string, string>> = {
  [itemId('onboarding', 3)]:
    'Every plan has the same price for each seat. A discount needs a yes from your manager.',
  [itemId('onboarding', 6)]:
    'Start a renewal call with what went well this year. Name the price once, then wait.',
  [itemId('single', 1)]:
    'Pick up your badge at the front desk. Your buddy meets you there at nine.',
  [itemId('grown', 2)]: 'Before you share a price list, look for names of customers in it.',
};

const escaped = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const starting = (word: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(word)}`, 'giu');

/** The text with every place where one of the words starts, or null without any. */
function pieceOf(text: string, words: readonly string[]): FoundPiece | null {
  const marks = words
    .flatMap((word) => [...text.matchAll(starting(word))])
    .map(({ index, 0: found }): [number, number] => [index, index + found.length])
    .sort(([one], [other]) => one - other);
  return marks.length > 0 ? { text, marks } : null;
}

const lessonsOf = ({ course, modules }: MockEnrolment): MockEnrolment['course'][] =>
  modules ? modules.flatMap(({ items }) => items.map((item) => item.course)) : [course];

function search({ enrolments }: Session, words: readonly string[]): FoundLesson[] {
  const open = enrolments.filter(({ removed, course }) => !removed && course.published);
  const found = open.flatMap((enrolment) =>
    lessonsOf(enrolment).flatMap((lesson) => {
      const isCourse = lesson.id === enrolment.course.id;
      const about = lesson.description ?? '';
      const written = WRITTEN[lesson.id] ?? '';
      const all = `${isCourse ? '' : lesson.title} ${about} ${written}`;
      if (lesson.content === null || !words.every((word) => all.search(starting(word)) >= 0)) {
        return [];
      }
      return {
        courseId: enrolment.course.id,
        courseTitle: enrolment.course.title,
        itemId: isCourse ? null : lesson.id,
        kind: lesson.content.kind,
        title: lesson.title,
        piece: pieceOf(about, words) ?? pieceOf(written, words),
      };
    }),
  );
  const inTitle = ({ title }: FoundLesson): number => Number(pieceOf(title, words) !== null);
  return found.sort((one, other) => inTitle(other) - inTitle(one));
}

export function searchLessons(session: Session, url: URL): Answer {
  const query = LessonSearchQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return NOT_VALID;
  }
  const { q, cursor = '0', limit } = query.data;
  const found = search(session, q.split(/\s+/));
  const end = Number(cursor) + limit;
  return ok<FoundLessons>({
    items: found.slice(Number(cursor), end),
    nextCursor: found.length > end ? String(end) : null,
  });
}
