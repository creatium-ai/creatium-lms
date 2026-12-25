import { type Request } from 'express';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import {
  acceptInvite,
  CompanyClosedError,
  isInviteOf,
  type Database,
  type WhichOrganisation,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { hashOf } from '../invites/link.js';
import { accountsShareLms, companiesSignUp } from '../my-lms/settings.js';
import { isForPausedCompany } from './paused-company.js';
import { type Principal } from './principal.js';
import { type Reach } from './reach.js';
import { type TokenClaims } from './token.js';

/** What a request says about companies. Nothing here is trusted before the database agrees. */
export interface Asked {
  opened?: string;
  page?: string;
  invite?: string;
  writes: boolean;
  /** Only for someone whose company is paused for a move. The route says so, not the caller. */
  paused?: boolean;
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function askedBy(req: Request): Asked {
  const read = (name: string) => req.get(name)?.toLowerCase();
  return {
    opened: read(COMPANY_HEADERS.open),
    page: read(COMPANY_HEADERS.page),
    // A link's token keeps its case.
    invite: req.get(COMPANY_HEADERS.invite),
    writes: !READS.has(req.method),
    ...(isForPausedCompany(req) && { paused: true }),
  };
}

/** The invite link the person signed in from, when it is theirs. It says which LMS to open. */
async function joined(
  db: Database,
  { subject, email, emailVerified, name }: TokenClaims,
  { invite }: Asked,
  log: Log,
): Promise<string | undefined> {
  if (!invite || !companiesSignUp(process.env) || !email || !emailVerified) {
    return undefined;
  }
  const another = accountsShareLms(process.env);
  // An invite to a closed LMS opens nothing. The account's other ones work on.
  const taken = await acceptInvite(db, { subject, email, name, another }, hashOf(invite)).catch(
    (error: unknown) => {
      if (error instanceof CompanyClosedError) {
        return undefined;
      }
      throw error;
    },
  );
  if (taken?.accepted) {
    log({ level: 'info', msg: 'invite accepted', ...taken.accepted });
  }
  return taken?.organisationId;
}

/** Which of the account's organisations this request is for, once it may be more than one. */
export async function whichOrganisation(
  db: Database,
  claims: TokenClaims,
  reach: Reach,
  { asked, log }: { asked: Asked; log: Log },
): Promise<WhichOrganisation> {
  return reach === 'every'
    ? { opened: (await joined(db, claims, asked, log)) ?? asked.opened }
    : reach;
}

/**
 * An invite that is not taken is refused in words, and not passed over for another LMS of the
 * account. The same words for every reason, so they say nothing about the account.
 */
export async function checkInvite(db: Database, { id }: Principal, { invite }: Asked) {
  if (!invite || !companiesSignUp(process.env)) {
    return;
  }
  if (!(await isInviteOf(db, hashOf(invite), id))) {
    throw new ApiError(
      'invite_not_accepted',
      'This invite cannot be used with the account you signed in with. Ask the person who invited you for a new one.',
    );
  }
}

/**
 * A page left open in another tab goes on asking for the LMS it was made for. Answering it from
 * the one opened since would show or change the wrong company. A write that names no page is
 * refused too, as soon as there is another company it could have been meant for.
 */
export function checkPage({ organisationId, elsewhere }: Principal, { page, writes }: Asked): void {
  const right = page === undefined ? !(writes && elsewhere) : page === organisationId;
  if (!right) {
    throw new ApiError(
      'company_changed',
      'You opened another LMS in this browser. Reload this page. Nothing was changed.',
    );
  }
}
