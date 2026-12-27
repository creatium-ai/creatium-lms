import {
  CompanyClosedError,
  dropEndedKey,
  ENDED_KEY_TRIES,
  endConnections,
  requireOpenCompany,
  takeEndedKey,
  type Database,
  type EndedKey,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { forgetToken } from './personal.js';
import { type Connectors } from './settings.js';

const REMOVED = 'connector of a deactivated person removed';
const GIVEN_UP = 'connector of a deactivated person given up: never revoked';

/** Asks once. A provider that refuses or does not answer is not asked again. */
async function forgetOne(db: Database, connectors: Connectors, ended: EndedKey, log: Log) {
  const { provider, tries } = ended;
  if (tries > ENDED_KEY_TRIES) {
    log({ level: 'error', msg: GIVEN_UP, provider });
  } else {
    const token = connectors.box.open(ended, ended);
    // The one before can take long enough for this company to close.
    const revoked = await forgetToken(db, connectors, ended, token, () =>
      requireOpenCompany(db, ended.organisationId),
    );
    log({ level: 'info', msg: REMOVED, provider, revoked });
  }
  await dropEndedKey(db, ended);
}

/**
 * Someone who was deactivated cannot sign in to disconnect, so it is done for them. All of them are
 * disconnected here first, then their keys are revoked one by one. A key stays until that is over:
 * when the server ends or the fault is here, it is tried again, and the others go on.
 */
export async function forgetEnded(db: Database, connectors: Connectors, log: Log): Promise<void> {
  await endConnections(db);
  for (let ended = await takeEndedKey(db); ended !== undefined; ended = await takeEndedKey(db)) {
    try {
      await forgetOne(db, connectors, ended, log);
    } catch (err) {
      // One of a company that closed waits until it is open again.
      if (!(err instanceof CompanyClosedError)) {
        const { provider } = ended;
        const reason = reasonOf(err);
        log({ level: 'error', msg: `${REMOVED}, but not revoked`, provider, reason });
      }
    }
  }
}
