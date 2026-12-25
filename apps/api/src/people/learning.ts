import { type PersonLearning } from '@open-lms/contracts';
import { learningOf, type Database, type LearningOfPerson } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { overUnits, scopeOf } from '../http/access.js';

const READ_PROGRESS = overUnits('progress.read');

const toLearning = ({ given, done, lastActiveAt }: LearningOfPerson): PersonLearning => ({
  given,
  done,
  lastActiveAt: lastActiveAt?.toISOString() ?? null,
});

/**
 * How each of these people is doing, in one read however many they are. Null for a person whose
 * progress the caller may not see.
 */
export async function learningFor(
  db: Database,
  principal: Principal,
  ids: readonly string[],
): Promise<(id: string) => PersonLearning | null> {
  const scope = scopeOf(principal, READ_PROGRESS);
  const learning = scope && (await learningOf(db, scope, ids));
  return (id) => {
    const found = learning?.get(id);
    return found ? toLearning(found) : null;
  };
}
