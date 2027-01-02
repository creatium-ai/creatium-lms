import {
  CompanyClosedError,
  dropEndedKey,
  ENDED_KEY_TRIES,
  endConnections,
  grantFamily,
  prepareEndedRevoke,
  replacementKey,
  requireOpenCompany,
  restoreEndedTry,
  takeEndedKey,
  type Database,
  type EndedKey,
} from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { forgetToken, REVOKE_MS } from './personal.js';
import { type Connectors } from './settings.js';

const REMOVED = 'connector of a deactivated person removed';
const GIVEN_UP = 'connector of a deactivated person given up: never revoked';

async function mayRevoke(db: Database, { box }: Connectors, ended: EndedKey, token: string) {
  const { provider } = ended;
  const current = await replacementKey(db, ended, grantFamily(provider));
  await requireOpenCompany(db, ended.organisationId);
  if (!current) {
    return readyToRevoke(db, ended);
  }
  // Only revoke across a reconnect when the request targets a distinct refresh token.
  if (provider !== 'hubspot') {
    return false;
  }
  const replacement = box.open(current, ended);
  return replacement !== undefined && replacement !== token && (await readyToRevoke(db, ended));
}

async function readyToRevoke(db: Database, ended: EndedKey) {
  if (!(await prepareEndedRevoke(db, ended, REVOKE_MS))) {
    throw new Error('The turn to remove this connection expired');
  }
  return true;
}

/** Asks once. A provider that refuses or does not answer is not asked again. */
async function forgetOne(db: Database, connectors: Connectors, ended: EndedKey, log: Log) {
  const { provider, tries } = ended;
  if (tries > ENDED_KEY_TRIES) {
    log({ level: 'error', msg: GIVEN_UP, provider });
  } else {
    const token = connectors.box.open(ended, ended);
    // A different server may have the new install key during rotation.
    if (token === undefined && ended.readyMadeClientId === null) {
      log({ level: 'info', msg: REMOVED, provider, revoked: false });
      return;
    }
    const revoked = await forgetToken(db, connectors, ended, token, (old) =>
      mayRevoke(db, connectors, ended, old),
    );
    log({ level: 'info', msg: REMOVED, provider, revoked });
  }
  await dropEndedKey(db, ended);
}

/**
 * Someone who was deactivated cannot sign in to disconnect, so it is done for them. All of them are
 * disconnected here first, then their keys are revoked one by one. A key stays until that is over:
 * when the server ends or the fault is here, it is tried again, and the others go on. A server that
 * is told to stop takes no other key.
 */
export async function forgetEnded(
  db: Database,
  connectors: Connectors,
  log: Log,
  stopping?: AbortSignal,
): Promise<void> {
  await endConnections(db);
  const next = async () => (stopping?.aborted ? undefined : await takeEndedKey(db));
  for (let ended = await next(); ended !== undefined; ended = await next()) {
    try {
      await forgetOne(db, connectors, ended, log);
    } catch (err) {
      // One of a company that closed waits until it is open again.
      if (err instanceof CompanyClosedError) {
        await restoreEndedTry(db, ended);
      } else {
        const { provider } = ended;
        const reason = reasonOf(err);
        log({ level: 'error', msg: `${REMOVED}, but not revoked`, provider, reason });
      }
    }
  }
}
