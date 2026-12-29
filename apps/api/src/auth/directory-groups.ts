import { followDirectory, type Database } from '@open-lms/db';
import { type Log } from '../http/request-context.js';
import { type Principal } from './principal.js';
import { pastTime } from './signed-in-at.js';
import { type TokenClaims } from './token.js';

/**
 * Puts the person in the groups that are linked to their directory groups, and takes them out of
 * the others. Nobody is kept out of the LMS because another change is in the way.
 */
export async function applyDirectoryGroups(
  db: Database,
  { id, organisationId, followsDirectory }: Principal,
  claims: TokenClaims,
  log: Log,
): Promise<void> {
  const { directoryGroups: paths } = claims;
  const issuedAt = pastTime(claims.issuedAt);
  if (!followsDirectory || !paths || !issuedAt) {
    return;
  }
  const done = await followDirectory(db, { id, organisationId }, { paths, issuedAt });
  if (!done) {
    log({ level: 'info', msg: 'directory groups left for the next request', id });
  }
}
