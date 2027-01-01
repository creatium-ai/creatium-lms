import { canBeSeen, MAX_SCORE, withoutControl, type ReviewHandInBody } from '@open-lms/contracts';
import { HAND_IN_COPY as C } from './copy';

export interface ReviewDraft {
  comment: string;
  score: string;
}

export type ReviewErrors = Partial<Record<keyof ReviewDraft, string>>;
type Decision = ReviewHandInBody['decision'];
type Checked = { ok: true; body: ReviewHandInBody } | { ok: false; errors: ReviewErrors };

/** A score is left out, or a whole number from 0 to 100. */
function scoreOf(typed: string): number | null | undefined {
  const text = typed.trim();
  if (text === '') {
    return null;
  }
  return /^\d{1,3}$/.test(text) && Number(text) <= MAX_SCORE ? Number(text) : undefined;
}

/** The answer as typed, or what is wrong with it. Asking for changes takes a comment. */
export function checkReview(draft: ReviewDraft, decision: Decision): Checked {
  const written = withoutControl(draft.comment).trim();
  const comment = canBeSeen(written) ? written : null;
  const score = scoreOf(draft.score);
  const errors: ReviewErrors = {
    ...(decision === 'revise' && comment === null && { comment: C.commentMissing }),
    ...(score === undefined && { score: C.scoreWrong }),
  };
  const isRight = Object.keys(errors).length === 0;
  return isRight && score !== undefined
    ? { ok: true, body: { decision, comment, score } }
    : { ok: false, errors };
}
