import { servicesNotKept, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { accountsShareLms } from './settings.js';

/** At start: were such a service deleted, nobody could tell any more which accounts it had. */
export async function warnOfAccountsNotKept(db: Database, log: Log): Promise<void> {
  if (!accountsShareLms(process.env)) {
    return;
  }
  try {
    const services = await servicesNotKept(db);
    if (services.length > 0) {
      const msg = 'keep the accounts of these sign-in services with db:companies accounts-keep';
      log({ level: 'warn', msg, services });
    }
  } catch (err) {
    const msg = 'could not check whether the accounts of every sign-in service are kept';
    log({ level: 'error', msg, error: reasonOf(err) });
  }
}
