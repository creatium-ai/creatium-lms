import { isDeepStrictEqual } from 'node:util';
import { type OpensFor } from '../items/for-people.js';

/** The same number as in @open-lms/contracts; an API test keeps them equal. */
export const MOST_PEOPLE_CONDITIONS = 10;

type Rule = OpensFor | null;

/** One condition means the same with `any` as with `all`. */
const asksForAll = ({ match, conditions }: OpensFor): boolean =>
  match === 'all' || conditions.length === 1;

/**
 * One rule for who meets both of these. Undefined when they cannot be written as one, or when that
 * would ask for too much. Null: for everyone.
 */
export function bothRules(one: Rule, other: Rule): Rule | undefined {
  if (!one || !other || isDeepStrictEqual(one, other)) {
    return one ?? other;
  }
  if (!asksForAll(one) || !asksForAll(other)) {
    return undefined;
  }
  const isNew = (condition: OpensFor['conditions'][number]): boolean =>
    !one.conditions.some((known) => isDeepStrictEqual(known, condition));
  const conditions = [...one.conditions, ...other.conditions.filter(isNew)];
  return conditions.length > MOST_PEOPLE_CONDITIONS ? undefined : { match: 'all', conditions };
}
