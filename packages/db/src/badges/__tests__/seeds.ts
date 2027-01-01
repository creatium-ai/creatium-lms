import { policy } from '../../__tests__/people.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { type PeopleActor, type PeoplePolicy } from '../../people/types.js';
import { changeBadge, createBadge } from '../change.js';
import { type BadgeChanges, type BadgeRow, type NewBadge } from '../types.js';

/** Whoever may change the company's settings: in these tests an IT admin. */
export const RULES: PeoplePolicy = {
  ...policy('people'),
  mayAct: (roles) => roles.includes('it_admin'),
};
export const LIMIT = 3;

export const newBadge = (more: Partial<NewBadge> = {}) => ({
  name: 'First aid',
  about: 'Finished the first aid training.',
  shape: 'shield' as const,
  goal: { kind: 'hand' } as const,
  key: crypto.randomUUID(),
  limit: LIMIT,
  ...more,
});

export async function madeBadge(
  db: TestDb,
  actor: PeopleActor,
  more: Partial<NewBadge> = {},
): Promise<BadgeRow> {
  const made = await createBadge(db, actor, RULES, newBadge(more));
  if (!made.ok) {
    throw new Error(made.refused);
  }
  return made.badge;
}

/** Saves the badge as it was read, with these changes. */
export const save = (
  db: TestDb,
  actor: PeopleActor,
  { people: _people, picture: _picture, ...badge }: BadgeRow,
  changes: Partial<BadgeChanges>,
) => changeBadge(db, actor, RULES, { ...badge, ...changes });
