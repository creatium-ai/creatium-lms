// The answer of a learner to a poll, kept with their attempt.
import { AnswerPollBody, type AnswerPollResponse } from '@open-lms/contracts';
import { withItems } from './courses.ts';
import { complete, courseRefusal, NOT_FOUND, ok, refuse, shown, type Answer } from './learning.ts';
import { myPoll } from './poll-content.ts';
import type { Session } from './sessions.ts';

export function answerPoll(session: Session, attemptId: string, input: unknown): Answer {
  const found = withItems(session.enrolments).find(
    ({ attempt }) => attempt?.attemptId === attemptId,
  );
  const refused = courseRefusal(found);
  if (refused || !found?.attempt) {
    return refused ?? NOT_FOUND;
  }
  const { content } = found.course;
  const body = AnswerPollBody.safeParse(input);
  if (!body.success) {
    return refuse(400, 'validation_failed');
  }
  if (content?.kind !== 'poll' || content.withNames !== body.data.withNames) {
    return refuse(409, 'conflict');
  }
  found.attempt.picked = body.data.optionIds;
  complete(found, found.attempt, new Date().toISOString());
  const answer: AnswerPollResponse = {
    attempt: shown(found.attempt),
    poll: myPoll(content, body.data.optionIds),
  };
  return ok(answer);
}
