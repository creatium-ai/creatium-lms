import {
  InviteOpenParams,
  InviteOpenResponse,
  InviteJoinBody,
  InvitePasswordResponse,
  INVITE_PASSWORD_ERRORS,
  InviteResendResponse,
  InvitesBody,
  InvitesResponse,
  MailStatusResponse,
  Person,
  PersonParams,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type Log } from '../http/request-context.js';
import { passwordRule } from '../company-sign-up/password-rule.js';
import { type Making } from '../invites/account-state.js';
import { attemptCap } from '../invites/attempts.js';
import { sharedByKey } from '../invites/shared-work.js';
import { type JoinInvite } from '../google-sign-in/invite.js';
import { joinThroughLink, type PasswordGuard } from '../invites/password.js';
import {
  cancelInviteOf,
  inviteMany,
  openInvite,
  resendInvite,
  type Asker,
} from '../invites/service.js';
import { readySetup, type InviteSetup } from '../invites/setup.js';
import { type Principal } from '../auth/principal.js';
import { actorOf } from '../people/answer.js';
import { atMostAtOnce } from '../scorm/content/at-once.js';

const MANAGE_PEOPLE = 'people.manage';

interface Called {
  principal: Principal;
  requestId: string;
  log: Log;
}

function registerSending(api: Api, db: () => Database, setup: InviteSetup): void {
  const deps = ({ log }: Called) => ({ db: db(), setup: readySetup(setup), log });
  const asker = ({ principal, requestId }: Called): Asker => ({
    principal,
    actor: actorOf(principal, requestId),
  });

  // With `role`, the caller must also manage roles: asked with the people, in one transaction.
  api.route({
    method: 'post',
    path: '/invites',
    access: MANAGE_PEOPLE,
    body: InvitesBody,
    response: InvitesResponse,
    errors: ['company_people_limit'],
    handler: (called) => inviteMany(deps(called), asker(called), called.body),
  });

  api.route({
    method: 'post',
    path: '/people/:id/invite/resend',
    access: MANAGE_PEOPLE,
    params: PersonParams,
    response: InviteResendResponse,
    handler: (called) => resendInvite(deps(called), asker(called), called.params.id),
  });

  api.route({
    method: 'post',
    path: '/people/:id/invite/cancel',
    access: MANAGE_PEOPLE,
    params: PersonParams,
    response: Person,
    handler: (called) => cancelInviteOf(deps(called), asker(called), called.params.id),
  });
}

// Whoever holds the link has not signed in yet, so there is nobody to ask for a permission.
function registerLinkRoutes(api: Api, db: () => Database, setup: InviteSetup): JoinInvite {
  const { accounts, webOrigin } = setup;
  // Without its own address the API cannot see the sign-in page, so a password is asked for.
  const rule = passwordRule(webOrigin === undefined ? {} : accounts, webOrigin ?? '');
  const guard: PasswordGuard = {
    tries: attemptCap(setup.passwordTries),
    oneAtATime: atMostAtOnce(1),
  };
  const join: JoinInvite = (token, body, log) =>
    joinThroughLink({ db: db(), log, accounts, guard, rule }, token, body);
  // An account the invite could not make is finished from the link: once at a time for an invite
  // however many open it, and no longer than making one account may take.
  const making: Making = { once: sharedByKey(), withinMs: setup.accountTimeoutMs };

  api.route({
    method: 'get',
    path: '/invites/open/:token',
    access: 'public',
    params: InviteOpenParams,
    response: InviteOpenResponse,
    cacheControl: 'no-store',
    handler: ({ params, log }) =>
      openInvite({ db: db(), log, accounts, making, rule }, params.token),
  });

  // The link is the proof here too. It gives an account its first way in and never another.
  // The path is from when a password was the only one.
  api.route({
    method: 'post',
    path: '/invites/open/:token/password',
    access: 'public',
    params: InviteOpenParams,
    body: InviteJoinBody,
    response: InvitePasswordResponse,
    cacheControl: 'no-store',
    errors: INVITE_PASSWORD_ERRORS,
    handler: ({ params, body, log }) => join(params.token, body, log),
  });
  return join;
}

/**
 * Inviting people by email: send, send again, cancel, and the page behind a link. Answers the way
 * in through a link, so every other way in counts the same tries.
 */
export function registerInviteRoutes(api: Api, db: () => Database, setup: InviteSetup): JoinInvite {
  registerSending(api, db, setup);
  const join = registerLinkRoutes(api, db, setup);

  /** Whether invites go out by mail, so the screen can say a link will be shown instead. */
  api.route({
    method: 'get',
    path: '/mail/status',
    access: MANAGE_PEOPLE,
    response: MailStatusResponse,
    handler: () => ({ configured: setup.mailer.configured }),
  });
  return join;
}
