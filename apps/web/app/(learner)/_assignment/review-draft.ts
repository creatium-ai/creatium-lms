import {
  withoutControl,
  type PeerReviewContent,
  type SendPeerReviewBody,
} from '@open-lms/contracts';
import { ANSWER_MISSING } from './peer-copy';

type Questions = PeerReviewContent['questions'];
type Answer = SendPeerReviewBody['answers'][number];

/** What is typed or chosen, by the place of its question. */
export type ReviewDraft = Readonly<Record<number, string>>;
export type ReviewErrors = Readonly<Record<number, string>>;

type Checked = { ok: true; answers: Answer[] } | { ok: false; errors: ReviewErrors };

/** An answer to every question, or what is missing. */
export function checkAnswers(questions: Questions, draft: ReviewDraft): Checked {
  const errors: Record<number, string> = {};
  const answers = questions.map(({ answer }, at): Answer => {
    const typed = withoutControl(draft[at] ?? '').trim();
    if (typed === '') {
      errors[at] = ANSWER_MISSING[answer];
    }
    return answer === 'points' ? { points: Number(typed) } : { words: typed };
  });
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, answers };
}
