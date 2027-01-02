import { isDeepStrictEqual } from 'node:util';
import { type Transaction } from '../../audit.js';
import { type OpensFor } from '../items/for-people.js';
import { namesIn, type SeesPeople } from './names.js';

interface Ruled {
  id?: string;
  opensFor?: OpensFor | null;
}
type RuledModules = readonly (Ruled & { items: readonly Ruled[] })[];

/**
 * `people_hidden`: part of the rule is about groups or fields that the author may not see, so they
 * cannot know what they change. `no_such_people`: a group, a field or a choice that is not there for
 * them, or a field that is neither a list nor text.
 */
export type PeopleRefusal = 'people_hidden' | 'no_such_people';

/** A module and its lesson can have one id: that of a course that was divided. */
const keyed = (modules: RuledModules) =>
  modules.flatMap(({ items, ...module }) => [
    { key: `module ${module.id}`, rule: module.opensFor ?? null },
    ...items.map(({ id, opensFor }) => ({ key: `lesson ${id}`, rule: opensFor ?? null })),
  ]);

/** Refuses a changed rule about people, unless its author sees all of what it was and will be. */
export async function peopleRefusal(
  tx: Transaction,
  organisationId: string,
  { now, before }: { now: RuledModules; before: RuledModules },
  sees?: SeesPeople,
): Promise<PeopleRefusal | undefined> {
  const was = new Map(keyed(before).map(({ key, rule }) => [key, rule]));
  const changed = keyed(now).flatMap(({ key, rule }) => {
    const old = was.get(key) ?? null;
    return isDeepStrictEqual(old, rule) ? [] : [{ old, rule }];
  });
  if (changed.length === 0) {
    return undefined;
  }
  const rules = changed.flatMap(({ old, rule }) => [old, rule]).flatMap((one) => one ?? []);
  const nameOf = await namesIn(tx, organisationId, rules, sees);
  const conditionsOf = (rule: OpensFor | null) => rule?.conditions ?? [];
  if (changed.some(({ old }) => conditionsOf(old).some((one) => nameOf(one).state === 'hidden'))) {
    return 'people_hidden';
  }
  // One that was there before may stay: what it named was removed since, and it asks for nothing.
  const isNew = ({ old, rule }: (typeof changed)[number]) =>
    conditionsOf(rule).filter(
      (one) => !conditionsOf(old).some((other) => isDeepStrictEqual(one, other)),
    );
  return changed.flatMap(isNew).some((one) => nameOf(one).state !== 'there')
    ? 'no_such_people'
    : undefined;
}
