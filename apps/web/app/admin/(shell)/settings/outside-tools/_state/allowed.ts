import { LTI_FIELDS, type LtiField } from '@open-lms/contracts';

/**
 * The personal fields as they are `now`, with only what I ticked and unticked put on them: `was`
 * is what my form opened with. A field that someone else took away meanwhile stays away.
 */
export const withMyTicks = (
  now: readonly LtiField[],
  was: readonly LtiField[],
  mine: readonly LtiField[],
): LtiField[] =>
  LTI_FIELDS.filter((field) =>
    (was.includes(field) === mine.includes(field) ? now : mine).includes(field),
  );

/**
 * What the form opened with, for `withMyTicks`. `seen` is that, and each list that was sent and got
 * no answer: a field any of them had otherwise is one I ticked or unticked.
 */
export const beforeMyTicks = (
  mine: readonly LtiField[],
  seen: readonly (readonly LtiField[])[],
): LtiField[] =>
  LTI_FIELDS.filter((field) => {
    const isMine = mine.includes(field);
    return seen.some((one) => one.includes(field) !== isMine) ? !isMine : isMine;
  });
