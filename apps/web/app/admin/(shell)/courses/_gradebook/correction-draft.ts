import { MAX_SCORE, withoutControl, type CorrectGradeBody } from '@open-lms/contracts';
import { CORRECTION_COPY as C } from './correction-copy';

export interface CorrectionDraft {
  score: string;
  reason: string;
}

export const EMPTY: CorrectionDraft = { score: '', reason: '' };
export type CorrectionErrors = Partial<Record<keyof CorrectionDraft, string>>;
type Sent = Omit<CorrectGradeBody, 'seen'>;
type Checked = { ok: true; sent: Sent } | { ok: false; errors: CorrectionErrors };

const isScore = (text: string): boolean => /^\d{1,3}$/.test(text) && Number(text) <= MAX_SCORE;

/** A pasted reason can hold line breaks, and it is kept as one line. */
const oneLineOf = (text: string): string => withoutControl(text).replace(/\s+/g, ' ').trim();

/** What was typed, ready to be sent, or what is wrong with it. Taking back needs no score. */
export function checkCorrection(draft: CorrectionDraft, takesBack: boolean): Checked {
  const reason = oneLineOf(draft.reason);
  const score = draft.score.trim();
  const errors: CorrectionErrors = {
    ...(!takesBack && !isScore(score) && { score: C.scoreWrong }),
    ...(reason === '' && { reason: C.reasonMissing }),
  };
  return Object.keys(errors).length === 0
    ? { ok: true, sent: { score: takesBack ? null : Number(score), reason } }
    : { ok: false, errors };
}
