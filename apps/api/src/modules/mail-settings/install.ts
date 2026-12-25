import { singleOrganisation, type Database } from '@open-lms/db';

/** Mail set up in the LMS belongs to one company, so an install that others can join never uses it. */
export async function mayUseOwnMail(db: Database): Promise<boolean> {
  return process.env.COMPANY_SIGN_UP !== 'true' && (await singleOrganisation(db));
}
