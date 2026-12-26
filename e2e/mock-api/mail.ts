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

/** Whether they are no longer what the caller had on screen, as the API compares it. */
function isChanged({ query, state }: Call): boolean {
  const seen = query.get('savedAt');
  return seen !== null && seen !== (state.mailSettings?.savedAt ?? 'none');
}
// A test with a password of its own uses nothing that is saved.
const isOutdated = (call: Call, test: boolean, password?: string): boolean =>
  !(test && password) && isChanged(call);
const changed = () => failure('conflict', [{ path: 'savedAt', message: 'Changed' }]);

function change(call: Call, test: boolean): Answer {
  const { body, state } = call;
  if (!test && view(state).source === 'server') {
    return failure('conflict', [{ path: 'server', message: 'Set on server' }]);
  }
  const input = MailSettingsBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  const { password, ...fields } = input.data;
  if (isOutdated(call, test, password)) {
    return changed();
  }
  const saved = state.mailSettings;
  if (missingPassword(saved, input.data)) {
    return failure('validation_failed', [{ path: 'body.password', message: 'Enter a password' }]);
  }
  if (test) {
    return { status: 200, body: { result: 'ok' } };
  }
  const hasPassword = Boolean(password || saved?.hasPassword);
  state.mailSettings = { ...fields, hasPassword, savedAt: new Date().toISOString() };
  state.mail = 'sent';
  return { status: 200, body: view(state) };
}

function remove(call: Call): Answer {
  const { state } = call;
  if (view(state).source === 'server') {
    return failure('conflict', [{ path: 'server', message: 'Set on server' }]);
  }
  if (state.mailSettings && isChanged(call)) {
    return changed();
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
