// Whom a lesson or a module opens for, with the names of its groups and fields. Every test has its own
// courses, so what is kept here is only read by who set it.
import type {
  OpensFor,
  PeopleCondition,
  SavedModule,
  ShownOpensFor,
  ShownPeopleCondition,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { groupsNow, ownFieldsNow, permissionsNow } from './people.ts';

function named(token: string, condition: PeopleCondition): ShownPeopleCondition {
  if ('group' in condition) {
    const { group } = condition;
    return { group, name: groupsNow(token).find(({ id }) => id === group)?.name ?? null };
  }
  const { field, is } = condition;
  const found = ownFieldsNow(token).find(({ id }) => id === field);
  const choice = found?.options.find(({ id }) => id === is)?.name ?? null;
  return { field, is, name: found?.name ?? null, answer: found?.kind === 'text' ? is : choice };
}

/** What was sent, or what is there when nothing was. Null takes it away. */
export function opensForOf(
  token: string,
  sent: OpensFor | null | undefined,
  known: ShownOpensFor | undefined,
): ShownOpensFor | undefined {
  if (!sent) {
    return sent === undefined ? known : undefined;
  }
  return { match: sent.match, conditions: sent.conditions.map((one) => named(token, one)) };
}

/** Refuses a group or a field that is not there, or that the author may not see. */
export function peopleRefusal(token: string, sent: readonly SavedModule[]): Answer | null {
  const conditions = sent
    .flatMap((module) => [module.opensFor, ...module.items.map(({ opensFor }) => opensFor)])
    .flatMap((rule) => rule?.conditions ?? []);
  const maySee = permissionsNow(token).includes('people.read');
  return conditions.some((one) => !maySee || named(token, one).name === null)
    ? failure('conflict', [{ path: 'opensFor', message: 'mock: no such group or field' }])
    : null;
}
