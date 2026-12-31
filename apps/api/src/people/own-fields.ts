import { type Person, type PersonChangesBody } from '@open-lms/contracts';
import { ownValuesOf, type Database, type Outcome, type SeesOwnFields } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { refusalOf } from './answer.js';

/**
 * Whoever changes people sees what they have in every field of the company's own. Whoever only reads
 * them, such as a team manager, sees the fields an admin opened.
 */
export const seesOwnFields = ({ permissions }: Principal): SeesOwnFields =>
  permissions.includes('people.manage') ? 'all' : 'opened';

/** What a person the caller may read has in them. Nothing at all when there is no field to see. */
export async function ownFieldsOf(
  db: Database,
  principal: Principal,
  id: string,
): Promise<Pick<Person, 'ownFields'>> {
  const sees = seesOwnFields(principal);
  const ownFields = await ownValuesOf(db, principal.organisationId, id, sees);
  return ownFields ? { ownFields } : {};
}

/** Says which values of the request were refused, by their place, and then why. */
export function refuseOwnFields(outcome: Outcome, { ownFields = [] }: PersonChangesBody): void {
  if (outcome.ok || !outcome.ownFields) {
    return;
  }
  const { code, message, details = [] } = refusalOf(outcome.refused);
  const places = outcome.ownFields.map((id) => ownFields.findIndex((given) => given.id === id));
  throw new ApiError(code, message, [
    ...places.map((at) => ({ path: `body.ownFields.${at}.value`, message })),
    ...details,
  ]);
}
