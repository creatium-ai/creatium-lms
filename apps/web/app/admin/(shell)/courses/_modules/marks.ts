import type { LessonOpening, OpensFor } from '@open-lms/contracts';
import { datesOf, sameOpening, samePeople, type DraftOpening } from './opening';
import { bareOf } from './people';

/** What an author sets on a lesson, and all but the first on a module. */
export interface Marked {
  optional?: boolean;
  hidden?: boolean;
  opens?: DraftOpening;
}

/** What is written before a lesson, and after the last one of a module. */
export interface WithText {
  textAbove?: string | null;
  textBelow?: string | null;
}

/** No text and an empty one are the same. */
export const sameText = (one: WithText, other: WithText): boolean =>
  (one.textAbove || null) === (other.textAbove || null) &&
  (one.textBelow || null) === (other.textBelow || null);

export const sameMarks = (one: Marked & WithText, other: Marked & WithText): boolean =>
  sameText(one, other) &&
  Boolean(one.optional) === Boolean(other.optional) &&
  Boolean(one.hidden) === Boolean(other.hidden) &&
  sameOpening(one.opens, other.opens);

/** The same as the API takes it. */
interface SentMarks {
  optional?: boolean;
  hidden?: boolean;
  opens?: LessonOpening | null;
  opensFor?: OpensFor | null;
}

/** Sent only when it changed: who sees just a part of it cannot send it again. */
const whomSent = ({ opens }: Marked, was: Marked): Pick<SentMarks, 'opensFor'> =>
  samePeople(opens, was.opens) || opens?.people?.hidden ? {} : { opensFor: bareOf(opens?.people) };

/** Left out while they never were set, as the API keeps what it is not told. */
export function marksOf(now: Marked, was: Marked = {}): SentMarks {
  const isSet = (mark: 'optional' | 'hidden'): boolean => Boolean(now[mark] || was[mark]);
  const dates = datesOf(now.opens);
  return {
    ...(isSet('optional') && { optional: Boolean(now.optional) }),
    ...(isSet('hidden') && { hidden: Boolean(now.hidden) }),
    ...((dates || datesOf(was.opens)) && { opens: dates }),
    ...whomSent(now, was),
  };
}

/** The same for what is written around it. Null takes it away. */
export const textsOf = (now: WithText, was: WithText = {}): WithText => ({
  ...((now.textAbove || was.textAbove) && { textAbove: now.textAbove || null }),
  ...((now.textBelow || was.textBelow) && { textBelow: now.textBelow || null }),
});
