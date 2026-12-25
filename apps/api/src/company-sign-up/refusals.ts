import { nextCompanySlug, type confirmCompanySignUp, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { invalidCode } from './accounts.js';

export const taken = (slug: string) =>
  new ApiError('conflict', 'That company address is taken.', [
    { path: 'body.slug', message: slug },
  ]);

export const companiesFull = () =>
  new ApiError('conflict', 'This site cannot accept more companies.', [
    { path: 'companies', message: 'full' },
  ]);

type Refused = Exclude<Awaited<ReturnType<typeof confirmCompanySignUp>>, 'created'>;

export async function refusalOf(db: Database, result: Refused): Promise<ApiError> {
  if (result === 'invalid') {
    return invalidCode();
  }
  if (result === 'full') {
    return companiesFull();
  }
  return taken(await nextCompanySlug(db, result.taken));
}
