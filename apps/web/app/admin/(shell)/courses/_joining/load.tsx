import 'server-only';
import type { ReactNode } from 'react';
import { fetchCourseRequests } from '../../../../_api/course-joining';
import { SectionProblem } from '../_course/section-parts';
import { answerRequests, changeJoinRules } from './actions';
import { REQUESTS_COPY } from './copy';
import { JoinRulesCard } from './JoinRulesCard';
import { Requests } from './Requests';

export interface Joining {
  /** The settings. Only for a course people can find: they do nothing without that. */
  card: ReactNode;
  requests: ReactNode;
  /** Every place is taken, which is said before more people are enrolled. */
  full: boolean;
}

const NOTHING: Joining = { card: null, requests: null, full: false };

/** How people who are not enrolled get the course, for someone who may enroll people. */
export async function loadJoining(courseId: string): Promise<Joining> {
  const result = await fetchCourseRequests(courseId).catch(() => null);
  if (!result?.ok) {
    return result?.kind === 'forbidden' || result?.kind === 'not_found'
      ? NOTHING
      : { ...NOTHING, requests: <SectionProblem text={REQUESTS_COPY.problem} /> };
  }
  const { offered, places, taken, askFirst } = result.data;
  return {
    card: offered ? (
      <JoinRulesCard
        key={`joining-${courseId}`}
        courseId={courseId}
        initial={{ offered, places, taken, askFirst }}
        save={changeJoinRules}
      />
    ) : null,
    requests: <Requests courseId={courseId} view={result.data} answer={answerRequests} />,
    full: offered && places !== null && taken >= places,
  };
}
