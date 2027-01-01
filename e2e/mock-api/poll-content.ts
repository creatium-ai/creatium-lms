// What a poll in the mock API asks, and what the caller sees of it.
import type { CourseContent, MyPoll } from '@open-lms/contracts';

export type Poll = Extract<CourseContent, { kind: 'poll' }>;

const OPTION = (place: number): string =>
  `7a7a7a7a-0000-4000-8000-${String(place).padStart(12, '0')}`;

export const helpPoll = (): Poll => ({
  kind: 'poll',
  question: 'What would help you most this month?',
  options: ['Practice calls', 'A checklist', 'Time with a coach'].map((text, index) => ({
    id: OPTION(index + 1),
    text,
  })),
  many: false,
  showResults: 'after_answer',
  withNames: false,
});

/** How many others picked each answer, by its place. The answer of the caller waits for more. */
const OTHERS = [2, 1, 0];

/** What the caller sees of a poll: nothing about the others until they answered. */
export function myPoll(poll: Poll, optionIds: string[] = []): MyPoll {
  const isShown = optionIds.length > 0 && poll.showResults === 'after_answer';
  const counts = poll.options.map(({ id }, index) => ({
    optionId: id,
    count: OTHERS[index] ?? 0,
  }));
  const others = OTHERS.reduce((sum, count) => sum + count, 0);
  return { optionIds, results: isShown ? { answered: others, counts } : null };
}
