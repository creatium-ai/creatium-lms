import 'server-only';
import type { InviteResult } from '@open-lms/contracts';
import { fetchCourse } from '../../_api/courses';
import { enrolRound } from '../(shell)/courses/_actions/enrol';
import { ROUND_SIZE } from '../(shell)/courses/_enrol/rounds';

/** What became of the course of setup for who was invited there. */
export interface Given {
  id: string;
  /** Learners see a draft only once it is published. */
  published: boolean;
  /** The addresses of those who could not be enrolled. */
  left: string[];
}

// `just_invited` is the answer when the same list is sent again after the first answer was lost.
const isInvited = ({ outcome }: InviteResult): boolean =>
  outcome === 'invited' || outcome === 'just_invited';

/** Enrolls who was just invited. Again changes nothing, so a list may be sent twice. */
export async function giveCourse(
  courseId: string,
  results: readonly InviteResult[],
): Promise<Given | null> {
  const invited = results.filter(isInvited);
  if (invited.length === 0) {
    return null;
  }
  const ids = invited.flatMap(({ personId }) => personId ?? []);
  const enrolled = new Set<string | undefined>();
  for (let start = 0; start < ids.length; start += ROUND_SIZE) {
    for (const one of await enrolRound(courseId, ids.slice(start, start + ROUND_SIZE))) {
      if (one.outcome === 'enrolled') {
        enrolled.add(one.userId);
      }
    }
  }
  const course = await fetchCourse(courseId);
  return {
    id: courseId,
    // When it is not known, nothing is said about it.
    published: !course.ok || course.data.published,
    left: invited.filter(({ personId }) => !enrolled.has(personId)).map(({ email }) => email),
  };
}
