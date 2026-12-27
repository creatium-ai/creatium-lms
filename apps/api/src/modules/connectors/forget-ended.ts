import {
  CompanyClosedError,
  removeEndedConnection,
  requireOpenCompany,
  type Database,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { forgetToken } from './personal.js';
import { type Connectors } from './settings.js';

type Ended = NonNullable<Awaited<ReturnType<typeof removeEndedConnection>>>;

function forgetOne(db: Database, connectors: Connectors, ended: Ended): Promise<boolean> {
  const token = connectors.box.open(ended, ended);
  // A previous revocation can take long enough for a later company in the batch to close.
  return forgetToken(db, connectors, ended, token, () =>
    requireOpenCompany(db, ended.organisationId),
  ).catch((error: unknown) => {
    if (error instanceof CompanyClosedError) {
      return false;
    }
    throw error;
  });
}

/**
 * Someone who was deactivated cannot sign in to disconnect, so it is done for them. Each is deleted
 * here before it is revoked, so nothing comes back to one that fails: a failure is for one alone.
 */
export async function forgetEnded(db: Database, connectors: Connectors, log: Log): Promise<void> {
  const msg = 'connector of a deactivated person removed';
  for (
    let ended = await removeEndedConnection(db);
    ended !== undefined;
    ended = await removeEndedConnection(db)
  ) {
    const { provider } = ended;
    try {
      const revoked = await forgetOne(db, connectors, ended);
      log({ level: 'info', msg, provider, revoked });
    } catch (err) {
      log({ level: 'error', msg: `${msg}, but not revoked`, provider, reason: reasonOf(err) });
    }
  }
}
