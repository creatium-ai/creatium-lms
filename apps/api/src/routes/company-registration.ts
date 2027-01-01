import {
  ApproveJoinResponse,
  CheckJoinBody,
  CheckJoinResponse,
  CompanyRegistration,
  CompanyRegistrationBody,
  JoinCompanyBody,
  JoinCompanyResponse,
  WaitingToJoinList,
  WaitingToJoinParams,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { z } from 'zod';
import {
  approveJoin,
  changeRegistration,
  declineJoin,
  registrationOf,
  waitingToJoin,
} from '../company-registration/admin.js';
import { askToJoin, checkJoin } from '../company-registration/join.js';
import { registering, takesPeople, type Registering } from '../company-registration/setup.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { readySetup, type InviteSetup } from '../invites/setup.js';
import { actorOf } from '../people/answer.js';

const SETTINGS = '/company-registration';
const WAITING = '/company-registration/requests';
const ONE = '/company-registration/requests/:id';
const JOIN = '/join-company';

function registerSettings(api: Api, db: () => Database, setup: Registering | undefined): void {
  // Whoever may change the company's settings.
  const access = 'platform.manage';
  api.route({
    method: 'get',
    path: SETTINGS,
    access,
    response: CompanyRegistration,
    handler: ({ principal }) => registrationOf(db(), setup, principal),
  });
  api.route({
    method: 'put',
    path: SETTINGS,
    access,
    body: CompanyRegistrationBody,
    response: CompanyRegistration,
    handler: ({ principal, requestId, body }) =>
      changeRegistration(db(), setup, { principal, actor: actorOf(principal, requestId) }, body),
  });
}

function registerWaiting(api: Api, db: () => Database, invites: InviteSetup): void {
  // Whoever may add people.
  const access = 'people.manage';
  api.route({
    method: 'get',
    path: WAITING,
    access,
    response: WaitingToJoinList,
    handler: ({ principal }) => waitingToJoin(db(), principal.organisationId),
  });
  api.route({
    method: 'post',
    path: `${ONE}/approve`,
    access,
    params: WaitingToJoinParams,
    response: ApproveJoinResponse,
    errors: ['company_people_limit'],
    handler: ({ principal, requestId, params, log }) =>
      approveJoin(
        { db: db(), setup: readySetup(invites), log },
        { principal, actor: actorOf(principal, requestId) },
        params.id,
      ),
  });
  api.route({
    method: 'delete',
    path: ONE,
    access,
    params: WaitingToJoinParams,
    response: z.null(),
    status: 204,
    handler: ({ principal, requestId, params }) =>
      declineJoin(db(), actorOf(principal, requestId), params.id),
  });
}

/** For people who are not signed in. Both are counted, and neither says who or what is here. */
function registerJoining(api: Api, db: () => Database, setup: Registering): void {
  const post = {
    method: 'post',
    access: 'public',
    cacheControl: 'no-store',
    errors: ['too_many_requests', 'company_people_limit'],
  } as const;
  api.route({
    ...post,
    path: JOIN,
    body: JoinCompanyBody,
    response: JoinCompanyResponse,
    handler: (request) => askToJoin(db(), setup, request),
  });
  api.route({
    ...post,
    path: `${JOIN}/check`,
    body: CheckJoinBody,
    response: CheckJoinResponse,
    handler: ({ clientAddress, body, log }) => {
      setup.limits.confirm(clientAddress);
      return checkJoin(db(), setup, body, log);
    },
  });
}

/** People with a work address joining a company by themselves. Answers whether a company has it on. */
export function registerCompanyRegistration(
  api: Api,
  db: () => Database,
  { invites, log }: { invites: InviteSetup; log: Log },
): (organisationId: string) => Promise<boolean> {
  const setup = registering(invites, log);
  registerSettings(api, db, setup);
  registerWaiting(api, db, invites);
  if (setup) {
    registerJoining(api, db, setup);
  }
  return async (organisationId) => setup !== undefined && takesPeople(db(), setup, organisationId);
}
