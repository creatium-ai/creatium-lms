import { inArray } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { scormPackages } from '../../schema.js';
import { type ModulePlan } from './plan.js';

/** Whether each item to write that plays SCORM has a package: a save never brings one. */
export async function haveAllPackages(
  tx: Transaction,
  { added, changed }: ModulePlan['items'],
): Promise<boolean> {
  const ids = [...added, ...changed].flatMap(({ id, kind }) => (kind === 'scorm' ? [id] : []));
  if (ids.length === 0) {
    return true;
  }
  const { itemId } = scormPackages;
  const found = await tx.selectDistinct({ itemId }).from(scormPackages).where(inArray(itemId, ids));
  return found.length === ids.length;
}
