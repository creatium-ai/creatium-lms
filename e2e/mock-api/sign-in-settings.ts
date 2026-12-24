import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SignInSettings, UpdateSignInSettings } from '@open-lms/contracts';
import { failure } from './answers.ts';
import { permissionsNow, send, readJson, whoCalls, personaFailure } from './people.ts';

const policies = new Map<string, SignInSettings>();
const initial: SignInSettings = {
  password: true,
  google: false,
  sso: false,
  emailCode: false,
  adminMfa: true,
  mfaRequired: false,
  available: { google: true, emailCode: true, sso: false },
  version: 0,
  editable: true,
};
export async function answerSignInSettings(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  if (!permissionsNow(caller.token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  const current = policies.get(caller.token) ?? initial;
  if (req.method === 'PATCH') {
    const changes = (await readJson(req)) as UpdateSignInSettings;
    if (current.version !== changes.version) {
      return send(res, failure('conflict'));
    }
    policies.set(caller.token, { ...current, ...changes, version: current.version + 1 });
  }
  send(res, { status: 200, body: policies.get(caller.token) ?? initial });
}
