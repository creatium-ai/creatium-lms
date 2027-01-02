import { GIVE_COURSES_LIMITS } from '@open-lms/contracts';
import { ENROLLED, ENROLLED_WITH_DUE, enrolledAnswers } from '../../people/_choose/results';
import { useSend } from '../../people/_choose/useSend';
import { enrolRoundAction } from '../_actions/actions';
import { enrolInRounds } from '../_enrol/rounds';
import type { Give } from './useGive';

/** Who is sent: those who do not have the course, and the others when they get the date too. */
function idsOf(people: ReadonlyMap<string, string>, { step, moves }: Give): string[] {
  if (step.kind !== 'preview' || step.counts.courses === 0) {
    return [];
  }
  const { haveIt, peopleLeftOut } = step.counts;
  const not = new Set(moves ? peopleLeftOut : [...peopleLeftOut, ...haveIt]);
  return [...people.keys()].filter((id) => !not.has(id));
}

/**
 * One course for more people than one save takes, or with a new date for who has it: the way
 * people are enrolled on the page of a course, ten at a time. Each of them gets an answer.
 */
export function useRounds(people: ReadonlyMap<string, string>, give: Give) {
  const course = [...give.courses.values()].at(0);
  const sending = useSend(async (ids, onProgress) => {
    const own = give.due.read();
    const due = own === null || own.kind === 'none' ? undefined : own;
    const results = await enrolInRounds(
      ids,
      (round) => enrolRoundAction(course?.id ?? '', round, due),
      onProgress,
      due !== undefined,
    );
    return results && enrolledAnswers(results);
  });
  const ids = idsOf(people, give);
  return {
    sending,
    isNeeded: give.moves || people.size > GIVE_COURSES_LIMITS.people,
    hasAny: ids.length > 0,
    words: give.moves ? ENROLLED_WITH_DUE : ENROLLED,
    place: course?.title ?? '',
    start: () => {
      // Its day can pass while the window is open: the field says what is wrong.
      if (give.due.read() === null) {
        give.back();
        return;
      }
      void sending.start(ids);
    },
  };
}
export type Rounds = ReturnType<typeof useRounds>;
