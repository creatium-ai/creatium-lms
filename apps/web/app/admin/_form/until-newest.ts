import type { ApiResult } from '../../_api/admin-call';

// Another try is needed only when someone else saves between my read and my write.
const TRIES = 3;

/** Whether the API refused a change for being made from older `fields` than there are now. */
const isMadeFromOlder = (answer: object, fields: readonly string[]): boolean => {
  const refusal = answer as Partial<ApiResult<unknown>>;
  const paths = refusal.ok === false && refusal.kind === 'conflict' ? refusal.paths : undefined;
  return (paths ?? []).some((path) => fields.includes(path));
};

/**
 * Makes a change that reads first and says what it read, and makes it again from what is there by
 * then when someone else saved one of these `fields` in between.
 */
export async function untilNewest<Answer extends object>(
  fields: readonly string[],
  change: () => Promise<Answer>,
  triesLeft = TRIES,
): Promise<Answer> {
  const answer = await change();
  return isMadeFromOlder(answer, fields) && triesLeft > 1
    ? untilNewest(fields, change, triesLeft - 1)
    : answer;
}
