import { permissionsOf } from '@open-lms/contracts';
import { findPerson, getMcpSettings, type CreatiumCourseRow, type Database } from '@open-lms/db';

type Asked = Pick<CreatiumCourseRow, 'organisationId' | 'askedBy' | 'via'>;

async function personMay(db: Database, { organisationId, askedBy }: Asked): Promise<boolean> {
  const person = askedBy && (await findPerson(db, { organisationId, units: 'all' }, askedBy));
  if (!person || person.status !== 'active') {
    return false;
  }
  return permissionsOf(person.roles.map(({ role }) => role)).includes('courses.manage');
}

async function assistantMay(
  db: Database,
  { organisationId, via }: Asked,
  assistantsWrite: boolean,
): Promise<boolean> {
  if (!via) {
    return true;
  }
  if (!assistantsWrite) {
    return false;
  }
  const settings = await getMcpSettings(db, organisationId);
  const { enabled, write, groupsOff } = settings;
  return enabled && settings[via] && write && !groupsOff.includes('courses');
}

/**
 * Whether the course could be asked for again now, by the same person in the same way.
 * `assistantsWrite`: this server lets assistants make changes at all.
 */
export const stillAllowed = async (
  db: Database,
  course: Asked,
  assistantsWrite: boolean,
): Promise<boolean> =>
  (await personMay(db, course)) && (await assistantMay(db, course, assistantsWrite));
