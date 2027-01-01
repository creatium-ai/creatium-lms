import { findLtiVisitor, type Database } from '@open-lms/db';
import { askedBy, checkPage } from '../auth/asked.js';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Authenticate } from '../http/route.js';
import { hashOf, newSecret } from './http.js';

const PREFIX = 'olv_';
const VISIT = /^Bearer (olv_[\w-]{43})$/i;

/** What lets somebody from another LMS in. It means nothing by itself, so it can end at any time. */
export const newVisitToken = (): string => PREFIX + newSecret();

/**
 * Also lets in who came from another LMS. They hold no role and no permission, whatever somebody
 * gave the account, and `onlyCourse` keeps them to the one course.
 */
export function withLtiVisitors(db: Database | undefined, others: Authenticate): Authenticate {
  return async (req) => {
    const token = VISIT.exec(req.get('Authorization') ?? '')?.[1];
    if (!token || !db) {
      return others(req);
    }
    const visitor = await findLtiVisitor(db, hashOf(token));
    if (!visitor) {
      throw new ApiError('unauthenticated', 'Open the course again in your other LMS');
    }
    const principal: Principal = { ...visitor, roles: [], permissions: [] };
    checkPage(principal, askedBy(req));
    return principal;
  };
}
