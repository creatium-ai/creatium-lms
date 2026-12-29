import { MarkCompleteBody, type CompletionMark } from '@open-lms/contracts';

/** The day and the reason, which is what tells one mark from another. */
export type Mark = Pick<CompletionMark, 'day' | 'reason'>;

export const seenOf = (mark: CompletionMark | null): Mark | null =>
  mark && { day: mark.day, reason: mark.reason };

export const sameMark = (one: Mark | null, other: Mark | null): boolean =>
  one?.day === other?.day && one?.reason === other?.reason;

/** What the fields hold while someone fills them in. */
export interface MarkDraft {
  /** "2026-12-01", as a date field gives it. */
  day: string;
  reason: string;
}

/** The reader's own calendar day, as a date field takes it. */
export const dayOf = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    at,
  );

export interface CheckedMark {
  /** What to send, or null while something is wrong. */
  mark: Mark | null;
  wrong: { day: boolean; reason: boolean };
}

/** The rule of the API, and that the day is not later than today where the reader is. */
export function checkMark({ day, reason }: MarkDraft, now = new Date()): CheckedMark {
  const { shape } = MarkCompleteBody;
  const wrong = {
    day: !shape.day.safeParse(day).success || day > dayOf(now),
    reason: !shape.reason.safeParse(reason).success,
  };
  const isRight = !wrong.day && !wrong.reason;
  return { mark: isRight ? { day, reason: reason.trim() } : null, wrong };
}
