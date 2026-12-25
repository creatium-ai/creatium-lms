import { MailSettingsBody, type MailSettings } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

const path = /^\/admin\/mail$/;
const access = 'platform.manage';

/** An install that can already mail invites starts with server settings. */
function view({ mail, mailSettings, mailNeedsKey }: State): MailSettings {
  if (mailSettings) {
    return { source: 'saved', settings: mailSettings };
  }
  return mail === 'not_configured'
    ? { source: 'none', needsKey: mailNeedsKey }
    : { source: 'server' };
}

function missingPassword(saved: MailSettings['settings'], fields: MailSettingsBody): boolean {
  const same = saved?.host === fields.host && saved.username === fields.username;
  return Boolean(saved?.hasPassword && !same && !fields.password);
}

function change({ body, state }: Call, test: boolean): Answer {
  if (!test && view(state).source === 'server') {
    return failure('conflict', [{ path: 'server', message: 'Set on server' }]);
  }
  const input = MailSettingsBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  const { password, ...fields } = input.data;
  const saved = state.mailSettings;
  if (missingPassword(saved, input.data)) {
    return failure('validation_failed', [{ path: 'body.password', message: 'Enter a password' }]);
  }
  if (test) {
    return { status: 200, body: { result: 'ok' } };
  }
  state.mailSettings = { ...fields, hasPassword: Boolean(password || saved?.hasPassword) };
  state.mail = 'sent';
  return { status: 200, body: view(state) };
}

function remove({ state }: Call): Answer {
  if (view(state).source === 'server') {
    return failure('conflict', [{ path: 'server', message: 'Set on server' }]);
  }
  delete state.mailSettings;
  state.mail = 'not_configured';
  return { status: 200, body: view(state) };
}

export const MAIL_ROUTES: Route[] = [
  {
    method: 'GET',
    pattern: path,
    access,
    run: ({ state }) => ({ status: 200, body: view(state) }),
  },
  { method: 'POST', pattern: /^\/admin\/mail\/test$/, access, run: (call) => change(call, true) },
  { method: 'PUT', pattern: path, access, run: (call) => change(call, false) },
  { method: 'DELETE', pattern: path, access, run: remove },
];
