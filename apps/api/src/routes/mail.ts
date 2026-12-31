import { MailSettings, MailSettingsBody, MailSettingsSeen } from '@open-lms/contracts';
import {
  findMailSettings,
  removeMailSettings,
  saveMailSettings,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { boxOf, changedMeanwhile, settingsFor } from '../modules/mail-settings/input.js';
import { mayUseOwnMail } from '../modules/mail-settings/install.js';
import {
  describeMail,
  isSavedBy,
  toStore,
  type MailAdmin,
} from '../modules/mail-settings/settings.js';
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
  query: MailSettingsSeen,
  response: MailSettings,
  errors: ['conflict'],
} as const;
type GetDb = () => Database;

export async function checkInstall(db: GetDb): Promise<void> {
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

/** What a change came to, or the refusal it was answered with. */
function done<T>(result: T | 'not_allowed' | 'changed_meanwhile'): T {
  if (result === 'changed_meanwhile') {
    throw changedMeanwhile();
  }
  if (result === 'not_allowed') {
    throw refusalOf('not_allowed');
  }
  return result as T;
}

function registerChanges(api: Api, db: GetDb, mail: MailAdmin): void {
  const beforeBody = () => checkChange(db, mail);
  const common = { ...changes, beforeBody };
  api.route({
    ...common,
    method: 'put',
    body: MailSettingsBody,
    handler: async ({ principal, requestId, query, body }) => {
      const box = boxOf(mail);
      const edit = { seen: seenOf(query), isSaved: isSavedBy(principal.id, body, box) };
      const { settings, previous } = await settingsFor(db(), mail, { body, ...edit });
      const input = toStore(body, settings.password, box);
      const actor = actorOf(principal, requestId);
      const saved = done(await saveMailSettings(db(), actor, policy, input, { ...edit, previous }));
      await mail.mailer.refresh();
      return describeMail(saved, box);
    },
  });
  api.route({
    ...common,
    method: 'delete',
    handler: async ({ principal, requestId, query }) => {
      const actor = actorOf(principal, requestId);
      done(await removeMailSettings(db(), actor, policy, seenOf(query)));
      await mail.mailer.refresh();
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
