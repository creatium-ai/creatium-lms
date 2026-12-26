import type { MailSettings } from '@open-lms/contracts';
import { differs, keepParts, type Clash, type Part } from '../../../courses/_form/keep-parts';
import { providerOf, valuesOf, type MailDraft, type Values } from './account';
import type { MailAction } from './change';
import { MEANWHILE as C } from './copy';

/** The form after someone else's change, and what to say about it. */
export interface Meanwhile extends MailDraft {
  message: string;
}

/** One thing on the form: a password typed for one server must never go to another. */
const ACCOUNT: Part<Values> = {
  label: 'Account',
  fields: ['host', 'port', 'username', 'password'],
  say: ({ host, port, username }) => C.account(`${host}, port ${port}`, username),
};
const PARTS: readonly Part<Values>[] = [
  ACCOUNT,
  { label: 'Sender name', fields: ['fromName'], say: ({ fromName }) => C.quoted(fromName) },
  { label: 'Sender address', fields: ['fromAddress'], say: ({ fromAddress }) => fromAddress },
];

/** What is new in the settings, and what that means for the form. */
function sayChanges(was: Values, typed: Values, now: Values, clashes: Clash[]): string[] {
  const password = typed.password ? [C.password] : [];
  if (clashes.length === 0) {
    return [...password, C.look];
  }
  const hasOthers = PARTS.some(
    ({ fields }) => !differs(was, typed, fields) && differs(was, now, fields),
  );
  const named = clashes.map(({ label, theirs }) => `${label} is now ${theirs}.`);
  return [...named, ...(hasOthers ? [C.others] : []), ...password, C.decide];
}

/** Puts what was typed on the settings as they are `now`. Nothing is saved by it. */
export function withTheirs(
  { settings, provider, values }: MailDraft,
  now: MailSettings,
  what: MailAction['do'],
  company: string,
): Meanwhile {
  if (!now.settings) {
    const message = `${C.lead('removed', what)} ${C.setUpAgain}`;
    return { settings: now, provider, values, message };
  }
  const was = valuesOf(settings.settings, undefined, company);
  const theirs = valuesOf(now.settings, undefined, company);
  const kept = keepParts(was, values, theirs, PARTS);
  return {
    settings: now,
    provider: differs(was, values, ACCOUNT.fields) ? provider : providerOf(now.settings),
    values: kept.values,
    message: [C.lead('changed', what), ...sayChanges(was, values, theirs, kept.clashes)].join(' '),
  };
}
