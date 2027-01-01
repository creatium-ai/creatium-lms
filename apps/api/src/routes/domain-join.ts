import { z } from 'zod';
import {
  CompanySignUpResponse,
  CompanySlug,
  ConfirmDomainJoinBody,
  DomainJoinBody,
  DomainJoinResponse,
} from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { askToJoin, finishJoin } from '../domain-join/service.js';
import { domainJoinSetup, joinLink } from '../domain-join/setup.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerDomainJoinSettings } from './domain-join-settings.js';

const path = '/companies/:slug/join';
const post = {
  method: 'post',
  access: 'public',
  cacheControl: 'no-store',
  params: z.object({ slug: CompanySlug }),
} as const;

export function registerDomainJoin(api: Api, db: () => Database, invites: InviteSetup, log: Log) {
  const setup = domainJoinSetup(invites, log);
  registerDomainJoinSettings(api, db, async () => (setup ? setup.available() : false));
  if (setup) {
    api.route({
      ...post,
      path,
      body: DomainJoinBody,
      response: CompanySignUpResponse,
      errors: ['too_many_requests'],
      handler: (request) => askToJoin(db(), setup, request),
    });
    api.route({
      ...post,
      path: path + '/confirm',
      body: ConfirmDomainJoinBody,
      response: DomainJoinResponse,
      errors: [
        'too_many_requests',
        'auth_unavailable',
        'conflict',
        'move_waiting',
        'move_finishing',
      ],
      handler: ({ params, clientAddress, body }) => {
        setup.limits.confirm(clientAddress);
        return finishJoin(db(), setup, params.slug, body);
      },
    });
  }
  return (id: string) => joinLink(db(), id, setup);
}
