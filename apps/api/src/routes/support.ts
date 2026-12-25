import {
  Support,
  SupportRequestBody,
  SupportRequestSaved,
  type SupportRequest,
} from '@open-lms/contracts';
import {
  listSupportRequests,
  saveSupportRequest,
  supportRequestEmailed,
  type Database,
  type SupportRequestRow,
} from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type Mailer } from '../mail/mailer.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { supportMessage } from '../support/message.js';
import { type SupportSettings } from '../support/settings.js';

const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);

export interface SupportDesk {
  settings?: SupportSettings;
  mailer: Mailer;
}

/** For the menu, on every page: from what is known already, without asking the database. */
export const showsSupport = (principal: Principal, settings?: SupportSettings): boolean =>
  settings !== undefined && principal.permissions.includes(ACCESS);

const toRequest = (row: SupportRequestRow, sent = row.emailedAt !== null): SupportRequest => ({
  id: row.id,
  subject: row.subject,
  createdAt: row.createdAt.toISOString(),
  sent,
});

function settingsOf({ settings }: SupportDesk): SupportSettings {
  if (!settings) {
    throw new ApiError('not_found', 'This LMS has no help address');
  }
  return settings;
}

function checkCanSend(desk: SupportDesk): Promise<void> {
  settingsOf(desk);
  if (!desk.mailer.configured) {
    throw new ApiError('conflict', 'This LMS cannot send email yet');
  }
  return Promise.resolve();
}

function registerAsk(api: Api, db: () => Database, desk: SupportDesk): void {
  api.route({
    method: 'post',
    path: '/admin/support/requests',
    access: ACCESS,
    beforeBody: () => checkCanSend(desk),
    body: SupportRequestBody,
    response: SupportRequestSaved,
    status: 201,
    errors: ['not_found', 'conflict', 'too_many_requests'],
    handler: async ({ principal, requestId, body, log }): Promise<SupportRequestSaved> => {
      const { email } = settingsOf(desk);
      const saved = await saveSupportRequest(db(), actorOf(principal, requestId), policy, body);
      if (saved === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      if (saved === 'too_many') {
        throw new ApiError('too_many_requests', 'Too many requests were sent. Try again later.');
      }
      const mail = await desk.mailer.send(supportMessage(email, principal, saved));
      if (mail.outcome !== 'sent') {
        const reason = mail.outcome === 'failed' ? mail.reason : mail.outcome;
        log({ level: 'warn', msg: 'support request kept, email not sent', reason });
        return { request: toRequest(saved.request, false), writeTo: email };
      }
      await supportRequestEmailed(db(), saved.request);
      return { request: toRequest(saved.request, true) };
    },
  });
}

/** Admins ask whoever runs the LMS. Answers 404 where no help address is set. */
export function registerSupportRoutes(api: Api, db: () => Database, desk: SupportDesk): void {
  api.route({
    method: 'get',
    path: '/admin/support',
    access: ACCESS,
    response: Support,
    errors: ['not_found'],
    handler: async ({ principal }): Promise<Support> => {
      const { email, paid } = settingsOf(desk);
      const rows = await listSupportRequests(db(), principal.organisationId);
      return {
        ...(desk.mailer.configured ? {} : { writeTo: email }),
        ...(paid && { paid }),
        requests: rows.map((row) => toRequest(row)),
      };
    },
  });
  registerAsk(api, db, desk);
}
