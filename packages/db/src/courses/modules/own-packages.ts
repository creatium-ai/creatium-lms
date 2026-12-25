import { inArray } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { scormPackages } from '../../schema.js';
import { type ModulePlan } from './plan.js';

/**
 * Whether each item that starts to play SCORM has a package: a save never brings one. One that
 * played it before stays as it is, also a course's from before modules, whose package is not on an
 * item yet.
 */
export async function haveAllPackages(
  tx: Transaction,
  { added, changed }: ModulePlan['items'],
  playedBefore: (id: string) => boolean,
): Promise<boolean> {
  const ids = [...added, ...changed]
    .filter(({ id, kind }) => kind === 'scorm' && !playedBefore(id))
    .map(({ id }) => id);
  if (ids.length === 0) {
    return true;
  }
  const { itemId } = scormPackages;
  const found = await tx.selectDistinct({ itemId }).from(scormPackages).where(inArray(itemId, ids));
  return found.length === ids.length;
}
