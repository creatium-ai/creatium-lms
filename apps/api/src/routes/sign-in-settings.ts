import { SignInSettings, UpdateSignInSettings } from '@open-lms/contracts';
import { readSignInSettings, writeSignInSettings } from '../auth/sign-in-policy.js';
import type { Api } from '../http/route.js';
import { otpVerified } from '../auth/principal.js';

const access = 'platform.manage';
const path = '/admin/sign-in-settings';

export function registerSignInSettings(api: Api): void {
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
    handler: async ({ principal, body, log }) => {
      const settings = await writeSignInSettings(
        principal.organisationId,
        body,
        principal[otpVerified],
      );
      log({
        level: 'info',
        msg: 'Sign-in settings saved',
        organisationId: principal.organisationId,
      });
      return settings;
    },
  });
}
