import { SignInSettings, UpdateSignInSettings } from '@open-lms/contracts';
import { recordAudit, SIGN_IN_FIELDS, type Database } from '@open-lms/db';
import { actorOf } from '../people/answer.js';
import { readSignInSettings, writeSignInSettings } from '../auth/sign-in-policy.js';
import type { Api } from '../http/route.js';
import { otpVerified } from '../auth/principal.js';

const access = 'platform.manage';
const path = '/admin/sign-in-settings';

export function registerSignInSettings(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path,
    access,
    response: SignInSettings,
    errors: ['auth_unavailable'],
    handler: ({ principal }) => readSignInSettings(principal.organisationId),
  });
  api.route({
    method: 'patch',
    path,
    access,
    response: SignInSettings,
    body: UpdateSignInSettings,
    errors: ['forbidden', 'conflict', 'precondition_failed', 'auth_unavailable'],
    handler: async ({ principal, body, requestId }) => {
      const { before, settings } = await writeSignInSettings(
        principal.organisationId,
        body,
        principal[otpVerified],
      );
      const changed = SIGN_IN_FIELDS.filter((field) => before[field] !== settings[field]);
      if (changed.length) {
        await db().transaction((tx) =>
          recordAudit(tx, actorOf(principal, requestId), {
            action: 'sign_in.settings_updated',
            targetId: principal.organisationId,
            details: { changed },
          }),
        );
      }
      return settings;
    },
  });
}
