import type {
  OpensFor,
  PeopleCondition,
  ShownOpensFor,
  ShownPeopleCondition,
} from '@open-lms/contracts';
import { type Database, type Names, namesIn, type ReadModule, type SeesPeople } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { allows } from '../http/access.js';

/**
 * What of the people of the company an author may choose from and read in a rule: the groups that
 * `GET /groups` answers them, and the fields that `GET /own-fields` does.
 */
export function seesPeople(principal: Principal): SeesPeople {
  const isReader = allows('people.read', principal);
  const seesAll = allows({ anyOf: ['people.manage', 'org.manage'] }, principal);
  const opened = isReader ? 'opened' : 'none';
  return { groups: isReader, fields: seesAll ? 'all' : opened };
}

function shownOf(rule: OpensFor, nameOf: Names): ShownOpensFor {
  const conditions = rule.conditions.flatMap((condition): ShownPeopleCondition[] => {
    const named = nameOf(condition);
    if (named.state === 'hidden') {
      return [];
    }
    const { name, answer = null } = named;
    return 'group' in condition ? [{ ...condition, name }] : [{ ...condition, name, answer }];
  });
  const isHidden = conditions.length < rule.conditions.length;
  return { match: rule.match, conditions, ...(isHidden && { hidden: true }) };
}

export type PeopleTeller = (rule: OpensFor | null | undefined) => { opensFor?: ShownOpensFor };

/** Says whom each lesson and module opens for, to somebody who sees this much. */
export async function peopleTeller(
  db: Database,
  organisationId: string,
  modules: readonly ReadModule[],
  sees: SeesPeople | undefined,
): Promise<PeopleTeller> {
  const rules = modules
    .flatMap(({ opensFor, items }) => [opensFor, ...items.map((item) => item.opensFor)])
    .flatMap((rule) => rule ?? []);
  const nameOf = await namesIn(db, organisationId, rules, sees);
  return (rule) => (rule ? { opensFor: shownOf(rule, nameOf) } : {});
}

const conditionOf = (condition: PeopleCondition): PeopleCondition =>
  'group' in condition
    ? { group: condition.group.toLowerCase() }
    : { field: condition.field.toLowerCase(), is: condition.is };

/** As the database keeps what was sent. Left out, it stays as it is; null, it is for everyone. */
export const sentOpensFor = (rule: OpensFor | null | undefined): { opensFor?: OpensFor | null } =>
  rule === undefined
    ? {}
    : { opensFor: rule && { match: rule.match, conditions: rule.conditions.map(conditionOf) } };
