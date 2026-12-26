import { MailSettings, MailSettingsBody } from '@open-lms/contracts';
import {
  findMailSettings,
  removeMailSettings,
  saveMailSettings,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { boxOf, settingsFor } from '../modules/mail-settings/input.js';
import { mayUseOwnMail } from '../modules/mail-settings/install.js';
import { describeMail, toStore, type MailAdmin } from '../modules/mail-settings/settings.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { type InviteSetup } from '../invites/setup.js';
import { registerCourseEmailRoutes } from './course-emails.js';
import { registerReminderRoutes } from './reminders.js';
import { registerMailTest } from './mail-test.js';

const PATH = '/admin/mail';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
const changes = {
  path: PATH,
  access: ACCESS,
  response: MailSettings,
  errors: ['conflict'],
} as const;
type GetDb = () => Database;

async function checkInstall(db: GetDb): Promise<void> {
  if (!(await mayUseOwnMail(db()))) {
    throw refusalOf('not_allowed');
  }
}

async function checkChange(db: GetDb, mail: MailAdmin): Promise<void> {
  await checkInstall(db);
  if (mail.mailer.server) {
    const message = 'Email is set up on the server. Ask whoever runs it to make changes.';
    throw new ApiError('conflict', message, [{ path: 'server', message }]);
  }
}

function registerChanges(api: Api, db: GetDb, mail: MailAdmin): void {
  const beforeBody = () => checkChange(db, mail);
  const common = { ...changes, beforeBody };
  api.route({
    ...common,
    method: 'put',
    body: MailSettingsBody,
    handler: async ({ principal, requestId, body }) => {
      const box = boxOf(mail);
      const { settings, previous } = await settingsFor(db(), mail, body);
      const input = toStore(body, settings.password, box);
      const actor = actorOf(principal, requestId);
      const saved = await saveMailSettings(db(), actor, policy, input, previous);
      if (saved === 'password_changed') {
        throw new ApiError('conflict', 'The mail password changed. Reload the page and try again.');
      }
      if (saved === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      mail.mailer.replace(settings);
      return describeMail(saved, box);
    },
  });
  api.route({
    ...common,
    method: 'delete',
    handler: async ({ principal, requestId }) => {
      const removed = await removeMailSettings(db(), actorOf(principal, requestId), policy);
      if (removed === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      mail.mailer.replace(undefined);
      return describeMail(undefined, mail.box);
    },
  });
}

/**
 * A single organisation's admin can manage the install's mail server. Every organisation has its own
 * switch for the emails about new courses.
 */
export function registerMailRoutes(
  api: Api,
  db: GetDb,
  mail: MailAdmin,
  invites: InviteSetup,
): void {
  const beforeBody = () => checkInstall(db);
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    beforeBody,
    response: MailSettings,
    handler: async (): Promise<MailSettings> =>
      mail.mailer.server
        ? { source: 'server' }
        : describeMail(await findMailSettings(db()), mail.box),
  });
  registerChanges(api, db, mail);
  registerMailTest(api, db, mail, beforeBody);
  registerCourseEmailRoutes(api, db, invites);
  registerReminderRoutes(api, db, invites);
}
